/**
 * Playing sounds. The code that decides when to play one only knows about
 * `SoundPlayer`, so tests can pass a fake and check what was asked for.
 *
 * This uses the browser's Web Audio directly instead of Phaser's sound
 * manager. Phaser waits for a click or a key press before it believes sound is
 * allowed, and nobody ever clicks on the exhibit.
 */
import type { ExhibitSettings } from "@blsc/contract";
import type { SoundName } from "./picks.ts";

export interface PlayOptions {
  /** Start this many seconds into the sound. */
  from?: number;
  /** Play only this many seconds of it. */
  length?: number;
  /** Wait this many seconds first. */
  delay?: number;
}

export interface SoundPlayer {
  play(name: SoundName, options?: PlayOptions): void;
  /** Fade it out quickly, or cancel it if it's still waiting to start. */
  stop(name: SoundName): void;
}

/**
 * What to multiply the sound by for these settings, 0 to 1. Ears hear steps in
 * loudness, not in this number, so it's squared: half way sounds about half as loud.
 */
export function gainFor({ sound, volume }: Pick<ExhibitSettings, "sound" | "volume">): number {
  return sound ? (volume / 100) ** 2 : 0;
}

/** Stopping dead makes a click, so sounds fade out over this many seconds. */
const FADE_SECONDS = 0.08;

interface Playing {
  name: SoundName;
  source: AudioBufferSourceNode;
  gain: GainNode;
}

export class WebAudioPlayer implements SoundPlayer {
  private readonly audio = new AudioContext();
  private readonly volume = this.audio.createGain();
  private readonly buffers = new Map<SoundName, AudioBuffer>();
  private playing: Playing[] = [];

  /** @param files Each sound's address. They load in the background. */
  constructor(files: Readonly<Record<SoundName, string>>) {
    this.volume.connect(this.audio.destination);
    for (const [name, url] of Object.entries(files)) void this.load(name as SoundName, url);
    // An ordinary browser stays silent until someone clicks or presses a key.
    // The exhibit's browser doesn't (ops/src/browser.ts).
    // Which event counts differs between a mouse and a touchscreen, so try them all.
    for (const type of ["pointerdown", "pointerup", "click", "keydown"]) {
      window.addEventListener(type, () => this.wake());
    }
  }

  /** Whether the browser isn't letting sound out yet. */
  get blocked(): boolean {
    return this.audio.state !== "running";
  }

  /** Ask the browser to let sound out. It only agrees once someone has used the page. */
  wake(): void {
    if (this.blocked) void this.audio.resume();
  }

  play(name: SoundName, { from = 0, length, delay = 0 }: PlayOptions = {}): void {
    const buffer = this.buffers.get(name);
    // While sound isn't allowed yet, starting one would save it up, and
    // they'd all play together later. Skip it, and ask again for the next one.
    if (this.blocked) return this.wake();
    if (!buffer) return;
    const source = this.audio.createBufferSource();
    const gain = this.audio.createGain();
    source.buffer = buffer;
    source.connect(gain).connect(this.volume);
    const entry = { name, source, gain };
    this.playing.push(entry);
    source.onended = () => {
      this.playing = this.playing.filter((other) => other !== entry);
      gain.disconnect();
    };
    source.start(this.audio.currentTime + delay, from, length);
  }

  stop(name: SoundName): void {
    const now = this.audio.currentTime;
    for (const { source, gain } of this.playing.filter((entry) => entry.name === name)) {
      gain.gain.setValueAtTime(1, now);
      gain.gain.linearRampToValueAtTime(0, now + FADE_SECONDS);
      source.stop(now + FADE_SECONDS);
    }
  }

  /** Staff changed the volume or muted it. Sounds already playing change too. */
  applySettings(settings: ExhibitSettings): void {
    const now = this.audio.currentTime;
    this.volume.gain.setTargetAtTime(gainFor(settings), now, FADE_SECONDS / 3);
  }

  /** The game works without a sound that won't load. */
  private async load(name: SoundName, url: string): Promise<void> {
    try {
      const reply = await fetch(url);
      if (!reply.ok) throw new Error(`status ${reply.status}`);
      this.buffers.set(name, await this.audio.decodeAudioData(await reply.arrayBuffer()));
    } catch (problem) {
      console.warn(`Could not load the sound "${name}", so it stays silent.`, problem);
    }
  }
}
