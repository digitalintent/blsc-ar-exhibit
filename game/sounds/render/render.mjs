// Turns every Strudel pattern in `game/sounds/` into an MP3 beside it.
//
//   node render.mjs            all of them
//   node render.mjs 14 16      only sounds whose folder starts with 14 or 16
//
// It opens a browser with no window, runs each pattern in Strudel for one
// cycle, and records what comes out faster than real time. Then ffmpeg trims
// the silence, sets the loudness and writes the MP3. See ../README.md.
import { execFileSync, spawnSync } from "node:child_process";
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import path from "node:path";
import { chromium } from "playwright";

const SOUNDS = path.resolve(import.meta.dirname, "..");
/** `glass-notes` is only there for "Star lit", which the game plays a note at a time. */
const FAMILIES = ["wood", "glass", "glass-notes"];
const SAMPLE_RATE = 44100;
/** Recorded after the cycle ends, so long echoes aren't cut off. */
const TAIL_SECONDS = 4;
/**
 * How loud the loudest moment of each sound is, in LUFS. A sound's `level` is
 * in moments.json. Both versions of a sound get the same loudness, so neither
 * wins a comparison just by being louder.
 */
const LOUDNESS = { soft: -25, normal: -21, big: -17 };
/** Never louder than this, in dB below the most a file can hold. */
const HIGHEST_PEAK = -1.5;

const only = process.argv.slice(2);
const moments = JSON.parse(readFileSync(path.join(SOUNDS, "moments.json"), "utf8")).filter(
  ({ id }) => only.length === 0 || only.some((start) => id.startsWith(start)),
);

const work = mkdtempSync(path.join(tmpdir(), "blsc-sounds-"));
const browser = await chromium.launch();
try {
  const page = await openStrudel(browser);
  for (const { id, level } of moments) {
    for (const family of FAMILIES) {
      const file = path.join(SOUNDS, id, family);
      if (!existsSync(`${file}.strudel`)) continue;
      const wav = path.join(work, `${id}-${family}.wav`);
      const { base64, problems } = await page.evaluate(renderOneCycle, {
        code: readFileSync(`${file}.strudel`, "utf8"),
        sampleRate: SAMPLE_RATE,
        tailSeconds: TAIL_SECONDS,
      });
      if (problems.length > 0) throw new Error(`${id} ${family}: ${problems.join("; ")}`);
      writeFileSync(wav, Buffer.from(base64, "base64"));
      const seconds = writeMp3(wav, `${file}.mp3`, LOUDNESS[level]);
      console.log(`${id} ${family}: ${seconds.toFixed(2)} s`);
    }
  }
} finally {
  await browser.close();
  rmSync(work, { recursive: true });
}

/** A blank page with Strudel loaded. Nothing is fetched from the internet. */
async function openStrudel(browser) {
  const strudel = createRequire(import.meta.url).resolve("@strudel/web");
  const script = path.join(path.dirname(strudel), "index.js");
  const page = await browser.newPage();
  // Strudel's effects need a "secure" page, and localhost counts as one.
  await page.route("**/*", (route) =>
    route.fulfill({ contentType: "text/html", body: "<!doctype html><title>Render</title>" }),
  );
  await page.goto("http://localhost/");
  await page.addScriptTag({ path: script });
  await page.evaluate(async () => {
    window.repl = await window.strudel.initStrudel();
  });
  return page;
}

/**
 * Runs in the page. Plays the pattern's first cycle into a recording and
 * returns it as a WAV file (32-bit float, so nothing clips), in base64.
 */
async function renderOneCycle({ code, sampleRate, tailSeconds }) {
  const s = window.strudel;
  const problems = [];
  // Strudel logs mistakes instead of throwing them. Collect them.
  const collect = (event) => {
    if (/error|warning/.test(event.detail.type ?? "") || /error/i.test(event.detail.message))
      problems.push(event.detail.message);
  };
  document.addEventListener("strudel.log", collect);

  const pattern = await window.repl.evaluate(code, false);
  if (!pattern) return { base64: "", problems: ["the pattern didn't run", ...problems] };
  const cps = window.repl.scheduler.cps;
  const length = Math.ceil((1 / cps + tailSeconds) * sampleRate);
  const recording = new OfflineAudioContext(2, length, sampleRate);
  s.setAudioContext(recording);
  s.setSuperdoughAudioController(null); // Strudel makes a new one for this recording
  await s.initAudio({ maxPolyphony: 1000 });

  const notes = pattern
    .queryArc(0, 1, { _cps: cps })
    .filter((note) => note.hasOnset())
    .sort((a, b) => a.whole.begin.valueOf() - b.whole.begin.valueOf());
  for (const note of notes) {
    const start = note.whole.begin.valueOf();
    note.ensureObjectValue();
    await s.superdough(note.value, start / cps, note.duration.valueOf() / cps, cps, start);
  }
  const audio = await recording.startRendering();
  document.removeEventListener("strudel.log", collect);
  s.resetGlobalEffects();

  const [left, right] = [audio.getChannelData(0), audio.getChannelData(1)];
  const bytes = new Uint8Array(44 + length * 8);
  const view = new DataView(bytes.buffer);
  const text = (at, letters) => [...letters].forEach((c, i) => (bytes[at + i] = c.charCodeAt(0)));
  text(0, "RIFF");
  view.setUint32(4, bytes.length - 8, true);
  text(8, "WAVEfmt ");
  view.setUint32(16, 16, true);
  view.setUint16(20, 3, true); // 3 means floating point
  view.setUint16(22, 2, true);
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, sampleRate * 8, true);
  view.setUint16(32, 8, true);
  view.setUint16(34, 32, true);
  text(36, "data");
  view.setUint32(40, length * 8, true);
  for (let i = 0; i < length; i++) {
    view.setFloat32(44 + i * 8, left[i], true);
    view.setFloat32(48 + i * 8, right[i], true);
  }
  let binary = "";
  for (let i = 0; i < bytes.length; i += 32768)
    binary += String.fromCharCode(...bytes.subarray(i, i + 32768));
  return { base64: btoa(binary), problems };
}

/** Trims the end, sets the loudness, writes the MP3. Returns its length in seconds. */
function writeMp3(wav, mp3, loudness) {
  const { loudest, peak } = measure(wav);
  // The MP3 is safe either way, but Strudel's own output would crackle.
  if (peak > 0) console.warn(`${path.relative(SOUNDS, mp3)}: too loud in Strudel, lower its gain`);
  const gain = Math.min(loudness - loudest, HIGHEST_PEAK - peak);
  // Trimming the end means trimming the start of the sound played backwards.
  const filters = [
    `volume=${gain.toFixed(2)}dB`,
    "areverse",
    "silenceremove=start_periods=1:start_threshold=-60dB",
    "afade=t=in:d=0.08",
    "areverse",
  ];
  ffmpeg("-i", wav, "-af", filters.join(","), "-c:a", "libmp3lame", "-q:a", "3", mp3);
  const length = execFileSync("ffprobe", [
    ...["-v", "error", "-show_entries", "format=duration", "-of", "csv=p=0", mp3],
  ]);
  return Number(length);
}

/** The loudest moment (LUFS over 0.4 s) and the highest peak (dB) of a file. */
function measure(file) {
  // The silence added in front lets very short sounds fill the 0.4 s window.
  const log = ffmpeg("-i", file, "-af", "adelay=1000:all=1,ebur128=peak=sample", "-f", "null", "-");
  const moments = [...log.matchAll(/ M:\s*(-?[\d.]+)/g)].map((match) => Number(match[1]));
  const peak = Number(log.match(/Peak:\s*(-?[\d.]+|-inf) dBFS/)?.[1]);
  if (moments.length === 0 || !Number.isFinite(peak)) throw new Error(`${file} is silent`);
  return { loudest: Math.max(...moments), peak };
}

function ffmpeg(...args) {
  const result = spawnSync("ffmpeg", ["-hide_banner", "-y", ...args], { encoding: "utf8" });
  if (result.status !== 0) throw new Error(result.stderr || String(result.error));
  return result.stderr;
}
