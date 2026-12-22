/**
 * Builds `src/modes/constellation/sky.json`, the real constellations the
 * Constellation mode uses, from Olaf Frohn's d3-celestial data (BSD-3-Clause,
 * see `src/modes/constellation/SKY-DATA-LICENSE.md`). Run it again only to
 * change which constellations are included:
 *
 *   node scripts/build-sky.mjs <folder with d3-celestial's data files>
 *
 * The folder needs `constellations.json`, `constellations.lines.json` and
 * `stars.6.json` from https://github.com/ofrohn/d3-celestial/tree/master/data.
 *
 * For each constellation it keeps the stars its lines join (with their
 * brightness), the lines as pairs of star numbers, and the brighter stars
 * around it, which the game shows when it zooms out after a constellation
 * is completed.
 */
import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";

/** Which constellations, and what to call them. Well known, and mostly in BC's sky. */
const CHOSEN = {
  UMa: "the Great Bear",
  UMi: "the Little Bear",
  Cas: "the Queen",
  Cep: "the King",
  Dra: "the Dragon",
  Ori: "the Hunter",
  Tau: "the Bull",
  Gem: "the Twins",
  Aur: "the Charioteer",
  CMa: "the Great Dog",
  Leo: "the Lion",
  Cnc: "the Crab",
  Vir: "the Maiden",
  Boo: "the Herdsman",
  CrB: "the Northern Crown",
  Her: "the Strongman",
  Lyr: "the Lyre",
  Cyg: "the Swan",
  Aql: "the Eagle",
  Del: "the Dolphin",
  Sco: "the Scorpion",
  Sgr: "the Archer",
  Peg: "the Winged Horse",
  And: "the Princess",
  Per: "the Hero",
  Ari: "the Ram",
};

/** Background stars this bright or brighter (smaller is brighter). */
const FIELD_MAGNITUDE = 5;
/** How far around the constellation to keep background stars, as a multiple of its size. */
const FIELD_REACH = 1.8;

const folder = process.argv[2];
if (!folder) throw new Error("Usage: node scripts/build-sky.mjs <d3-celestial data folder>");
const read = (name) => JSON.parse(readFileSync(join(folder, name), "utf8"));
const names = read("constellations.json").features;
const lines = read("constellations.lines.json").features;
const stars = read("stars.6.json").features.map((f) => ({
  ra: f.geometry.coordinates[0],
  dec: f.geometry.coordinates[1],
  mag: f.properties.mag,
}));

const round = (value, places) => Number(value.toFixed(places));
const radians = (degrees) => (degrees * Math.PI) / 180;
/** Angle between two sky positions, in degrees. */
function separation(a, b) {
  const cos =
    Math.sin(radians(a.dec)) * Math.sin(radians(b.dec)) +
    Math.cos(radians(a.dec)) * Math.cos(radians(b.dec)) * Math.cos(radians(a.ra - b.ra));
  return (Math.acos(Math.min(1, Math.max(-1, cos))) * 180) / Math.PI;
}
/** The catalogue star at this position, for its brightness. */
function brightness(point) {
  let best = null;
  for (const star of stars) {
    const away = separation(star, point);
    if (away < 0.05 && (!best || away < best.away)) best = { away, mag: star.mag };
  }
  return best ? best.mag : 5;
}

const sky = [];
for (const [id, meaning] of Object.entries(CHOSEN)) {
  const shape = lines.find((f) => f.id === id);
  const label = names.find((f) => f.id === id);
  if (!shape || !label) throw new Error(`No data for ${id}`);

  const points = [];
  const pairs = [];
  const indexOf = ([ra, dec]) => {
    let i = points.findIndex((p) => Math.abs(p.ra - ra) < 1e-3 && Math.abs(p.dec - dec) < 1e-3);
    if (i < 0) {
      points.push({ ra, dec });
      i = points.length - 1;
    }
    return i;
  };
  for (const polyline of shape.geometry.coordinates) {
    for (let k = 0; k + 1 < polyline.length; k++) {
      const a = indexOf(polyline[k]);
      const b = indexOf(polyline[k + 1]);
      if (a !== b && !pairs.some(([x, y]) => (x === a && y === b) || (x === b && y === a))) {
        pairs.push([a, b]);
      }
    }
  }

  // The centre, as the average direction of its stars.
  let x = 0;
  let y = 0;
  let z = 0;
  for (const p of points) {
    x += Math.cos(radians(p.dec)) * Math.cos(radians(p.ra));
    y += Math.cos(radians(p.dec)) * Math.sin(radians(p.ra));
    z += Math.sin(radians(p.dec));
  }
  const centre = {
    ra: (Math.atan2(y, x) * 180) / Math.PI,
    dec: (Math.atan2(z, Math.hypot(x, y)) * 180) / Math.PI,
  };
  const size = Math.max(...points.map((p) => separation(p, centre)));
  const own = (s) => points.some((p) => separation(p, s) < 0.05);
  const field = stars.filter(
    (s) => s.mag <= FIELD_MAGNITUDE && separation(s, centre) <= size * FIELD_REACH && !own(s),
  );

  sky.push({
    id,
    name: label.properties.name,
    meaning,
    stars: points.map((p) => [round(p.ra, 3), round(p.dec, 3), round(brightness(p), 2)]),
    lines: pairs,
    field: field.map((s) => [round(s.ra, 2), round(s.dec, 2), round(s.mag, 1)]),
  });
}

const out = new URL("../src/modes/constellation/sky.json", import.meta.url);
writeFileSync(out, `${JSON.stringify(sky)}\n`);
console.log(
  sky
    .map(
      (c) => `${c.id}: ${c.stars.length} stars, ${c.lines.length} lines, ${c.field.length} around`,
    )
    .join("\n"),
);
