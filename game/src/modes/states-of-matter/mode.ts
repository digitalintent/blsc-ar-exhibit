/**
 * States of matter: the group on the floor is a substance.
 *
 * Everything is made of tiny particles. What makes ice, water and steam
 * different is how close together the particles are and how much they move:
 *
 *   - In a SOLID the particles are packed close and locked in a neat
 *     pattern (a lattice). They can only sway on the spot.
 *   - In a LIQUID they are still close, but they slide past each other,
 *     so the liquid flows.
 *   - In a GAS they are far apart and fly around, bouncing off the walls.
 *
 * Here the visitors are the particles. Spread out and you're a gas, move
 * closer and you're a liquid, huddle together and you freeze into a solid.
 * The screen shows a cloud of small particles that copy whatever state the
 * group is in, and gather around the players.
 *
 * The game is a challenge: get into the state it asks for, quickly. The
 * rounds and points are in `challenge.ts`.
 *
 * This file has the rules only (no Phaser), so they can be tested. The
 * drawing is in `scene.ts`.
 */
import type { FloorPoint, FloorSize, ModeInfo, ModeLogic } from "../api.ts";
import { Challenge } from "./challenge.ts";

export const info: ModeInfo = {
  id: "states-of-matter",
  name: "States of matter",
  category: "cooperative",
  description: "Become a solid, a liquid or a gas together, as fast as you can.",
  instruction: "Spread out, or huddle up close",
  fewestPeople: 2,
};

// ---------------------------------------------------------------------------
// Tunable constants. Distances are in metres, times in seconds.
// ---------------------------------------------------------------------------

/** Closer than this (typical gap to your nearest neighbour) and the group is a solid, with plenty of room. */
export const SOLID_BELOW_M = 0.6;
/** Further apart than this and the group is a gas, on a floor with plenty of room. */
export const GAS_ABOVE_M = 1.5;
/**
 * On a crowded floor nobody can stand 1.5 m apart, so both lines come
 * closer: they're at most these shares of the gap people would have if they
 * spread out perfectly evenly over the floor.
 */
export const GAS_SHARE_OF_EVEN_GAP = 0.8;
export const SOLID_SHARE_OF_EVEN_GAP = 0.65;
/** But people can't stand much closer than this, so the solid line stops here. */
export const CLOSEST_SOLID_LINE_M = 0.45;
/** And the gas line stays at least this far above the solid line, so there's room to be a liquid. */
export const MIN_LIQUID_BAND_M = 0.12;
/** The most of the even gap that people manage to get, without standing in perfect rows. */
export const REACHABLE_SHARE_OF_EVEN_GAP = 0.95;
/**
 * Hysteresis: to change state, the gap has to go this far past a line.
 * Standing right on a line doesn't make the state flicker back and forth.
 * It's less when the lines are close together: at most this share of the
 * space between them.
 */
export const HYSTERESIS_M = 0.08;
export const HYSTERESIS_SHARE_OF_BAND = 0.25;
/** How quickly the measured gap follows the players. Bigger is calmer but slower. */
export const GAP_SMOOTHING_S = 0.5;
/** Once the state has changed, it stays at least this long, so the screen can't flip back and forth. */
export const MIN_STATE_S = 1.5;
/**
 * How long the number of players (none, one, a group) must stay changed
 * before we believe it. Stops a detection blink from changing anything.
 */
export const PRESENCE_HOLD_S = 0.5;
/**
 * The camera can see people hugging as one person. If a group seems to turn
 * into one person this close to its middle, it's still the group, huddled.
 */
export const HUDDLE_RADIUS_M = 0.5;
/**
 * But not for longer than this. After that it's more likely that the others
 * left, and the one still here should be told to bring a friend.
 */
export const HUDDLE_SECONDS = 8;
/** The gap we use when there's nobody to be near (0 or 1 players). Always a gas. */
export const LONELY_GAP_M = 2.5;

/**
 * How the particles move. The picture often reaches the projector as a
 * compressed video stream, a moment late. So everything is slow and smooth,
 * with no random shaking: that looks like noise and breaks up in the stream.
 * Solid is slowest, liquid flows a bit faster, gas is fastest and steady.
 */

/** How many particles to draw. Few enough to leave plenty of empty floor. */
export const PARTICLE_COUNT = 160;
/** Longest step the particles take at once, so a slow frame can't fling them. */
export const MAX_STEP_S = 0.1;
/** No particle in a solid or liquid moves faster than this (m/s), even when the state changes. */
export const GATHER_SPEED = 0.4;
/** How strongly particles head for their place (per second). Bigger is quicker. */
export const PULL_PER_S = 1;
/** How quickly particles take up a new speed (per second). Smaller is smoother. */
export const SPEED_EASE_PER_S = 4;

/** Gas: every particle flies at this one steady speed (m/s). */
export const GAS_SPEED = 0.35;
/** Gas with nobody on the floor: an even slower drift while we wait. */
export const CALM_SPEED = 0.12;
/** How much gas particles drift off a straight line (radians per √second). */
export const GAS_WOBBLE = 0.2;
/**
 * Gas: this share of the particles escape over the edge, as a real gas
 * escapes an open pan. They come back when the group condenses.
 */
export const ESCAPING_SHARE = 0.4;
/** How far past the edge escaped particles wait. */
export const ESCAPE_M = 0.15;

/** Liquid: particles flow in a pool this big around each player. */
export const LIQUID_RADIUS_M = 0.5;
/** Liquid: how fast the pool swirls (radians per second, on average). */
export const LIQUID_SWIRL = 0.25;

/** Solid: gap between neighbouring particles in the lattice. Shrinks to fit a small floor. */
export const LATTICE_GAP_M = 0.09;
/** Solid: the crystal is never wider than this share of the floor's shorter side. */
export const CRYSTAL_SHARE_OF_FLOOR = 0.9;
/** Solid: how far each particle sways around its place in the lattice. */
export const SOLID_SWAY_M = 0.012;
/** Solid: how long one sway takes. */
export const SOLID_SWAY_S = 4;
/** Solid: how slowly the crystal follows the group, so it glides rather than twitches. */
export const CRYSTAL_FOLLOW_S = 1;

// ---------------------------------------------------------------------------

export type MatterState = "solid" | "liquid" | "gas";

/** Who's playing: nobody, one person on their own, or a group. */
export type Presence = "empty" | "alone" | "group";

/** One small particle drawn on the floor. */
export interface Particle {
  x: number;
  y: number;
  /** Velocity in metres per second. */
  vx: number;
  vy: number;
  /**
   * Liquid: where in the pool around a player this particle flows. In a
   * solid, the angle also decides when in its sway this particle starts.
   */
  poolAngle: number;
  poolRadius: number;
  poolSwirl: number;
  /** Gas: whether this one escapes. */
  escapes: boolean;
  /** Solid: which lattice place this particle fills (an index into the lattice). */
  latticeSlot: number;
}

export interface StatesOfMatterOptions {
  /** Random numbers in [0, 1). Pass a seeded one in tests to get the same result every run. */
  random?: () => number;
  particleCount?: number;
}

export class StatesOfMatterLogic implements ModeLogic {
  /** The group's state right now. An empty floor is a calm gas. */
  state: MatterState = "gas";
  /** Nobody, one person or a group (held steady for PRESENCE_HOLD_S). */
  presence: Presence = "empty";
  /** Seconds since the state last changed. A new state has to last MIN_STATE_S. */
  timeInState = 0;
  /** How many times the state has changed since the mode started. */
  stateChanges = 0;
  /** The smoothed gap between neighbours in metres, the number the state is decided from. */
  gap = LONELY_GAP_M;
  /** Where the gap has to go to become a solid or a gas right now (metres). */
  solidLine = SOLID_BELOW_M;
  gasLine = GAS_ABOVE_M;
  hysteresis = HYSTERESIS_M;
  readonly challenge: Challenge;
  /** The particles to draw, in metres. Escaped ones are just off the floor. */
  readonly particles: Particle[] = [];

  private readonly random: () => number;
  /** Seconds since the game started. */
  time = 0;
  private floor: FloorSize = { width: 4, height: 3 };
  /** Where the solid crystal sits: the middle of the group. */
  private crystalCentre: FloorPoint = { x: 2, y: 1.5 };
  /** Lattice places as offsets from the centre, for a lattice gap of 1 m, nearest first. */
  private readonly lattice: FloorPoint[];
  /** The gap we were heading for last time someone was measurable. */
  private gapTarget = LONELY_GAP_M;
  /** How many people were in the group last time we could measure it. */
  private groupSize = 2;
  /** Seconds the group has looked like one person. */
  private oneFor = 0;
  /** A presence that has been seen but not yet held long enough to believe. */
  private newPresence: Presence = "empty";
  private newPresenceTime = 0;
  /** False until the first update has spread the particles over the floor. */
  private placed = false;

  constructor(options: StatesOfMatterOptions = {}) {
    this.random = options.random ?? Math.random;
    this.challenge = new Challenge(this.random);
    const count = Math.max(0, Math.floor(options.particleCount ?? PARTICLE_COUNT));
    this.lattice = hexLattice(count);
    for (let i = 0; i < count; i++) {
      const angle = this.random() * 2 * Math.PI;
      this.particles.push({
        // Somewhere on the floor, as a share of its width and height.
        // The first update scales these to metres, once we know the floor size.
        x: this.random(),
        y: this.random(),
        vx: Math.cos(angle) * CALM_SPEED,
        vy: Math.sin(angle) * CALM_SPEED,
        poolAngle: this.random() * 2 * Math.PI,
        // The square root spreads particles evenly over the pool, not bunched in the middle.
        poolRadius: Math.sqrt(this.random()) * LIQUID_RADIUS_M,
        poolSwirl: LIQUID_SWIRL * (0.5 + this.random()),
        escapes: i < count * ESCAPING_SHARE,
        latticeSlot: i,
      });
    }
  }

  update(people: readonly FloorPoint[], dt: number, floor: FloorSize): void {
    dt = Number.isFinite(dt) ? Math.min(Math.max(dt, 0), MAX_STEP_S) : 0;
    if (validFloor(floor)) this.floor = { width: floor.width, height: floor.height };
    if (!this.placed) this.spreadParticlesOverFloor();
    const players = people.filter((p) => Number.isFinite(p.x) && Number.isFinite(p.y));
    this.time += dt;
    this.timeInState += dt;

    if (players.length === 1) this.oneFor += dt;
    else if (players.length > 1) this.oneFor = 0;
    this.updatePresence(this.isHuddle(players) ? 2 : players.length, dt);
    this.updateGap(players, dt);
    this.updateState();
    if (players.length > 0) {
      const target = middle(players);
      const share = 1 - Math.exp(-dt / CRYSTAL_FOLLOW_S);
      this.crystalCentre = {
        x: this.crystalCentre.x + (target.x - this.crystalCentre.x) * share,
        y: this.crystalCentre.y + (target.y - this.crystalCentre.y) * share,
      };
    }
    this.moveParticles(players, dt);
    this.challenge.update(
      {
        state: this.state,
        timeInState: this.timeInState,
        presence: this.presence,
        reachable: reachableStates(this.groupSize, this.floor),
      },
      dt,
    );
  }

  /** Whether the one person the camera sees is really the group, standing very close. */
  private isHuddle(players: readonly FloorPoint[]): boolean {
    const [only] = players;
    if (!only || players.length > 1 || this.presence !== "group") return false;
    if (this.oneFor > HUDDLE_SECONDS) return false;
    const { x, y } = this.crystalCentre;
    return this.state !== "gas" && Math.hypot(only.x - x, only.y - y) < HUDDLE_RADIUS_M;
  }

  private spreadParticlesOverFloor(): void {
    for (const particle of this.particles) {
      particle.x *= this.floor.width;
      particle.y *= this.floor.height;
    }
    this.placed = true;
  }

  /** Count players, but only believe a change once it has lasted a moment. */
  private updatePresence(count: number, dt: number): void {
    const seen: Presence = count === 0 ? "empty" : count === 1 ? "alone" : "group";
    if (seen === this.presence) {
      this.newPresence = seen;
      this.newPresenceTime = 0;
      return;
    }
    if (seen !== this.newPresence) {
      this.newPresence = seen;
      this.newPresenceTime = 0;
    }
    this.newPresenceTime += dt;
    if (this.newPresenceTime >= PRESENCE_HOLD_S) this.presence = seen;
  }

  /** Measure how close people are, and ease the gap towards it. */
  private updateGap(players: readonly FloorPoint[], dt: number): void {
    if (players.length >= 2) {
      this.gapTarget = typicalGap(players);
      this.groupSize = players.length;
    } else if (this.isHuddle(players)) {
      this.gapTarget = 0;
    } else if (this.presence !== "group") {
      // Nobody, or one person: there's no one to be near, so it's a gas.
      this.gapTarget = LONELY_GAP_M;
    }
    // Otherwise the group seems to have vanished for a moment (a detection
    // blink). Keep heading for the last gap we measured.

    this.gap += (this.gapTarget - this.gap) * (1 - Math.exp(-dt / GAP_SMOOTHING_S));

    // The gas line depends on how much room each person has. It uses the
    // group size we last measured, so a blink doesn't move it either.
    const lines = linesFor(this.groupSize, this.floor);
    this.solidLine = lines.solid;
    this.gasLine = lines.gas;
    this.hysteresis = lines.hysteresis;
  }

  private updateState(): void {
    const next = stateWithHysteresis(
      this.state,
      this.gap,
      this.solidLine,
      this.gasLine,
      this.hysteresis,
    );
    if (next === this.state || this.timeInState < MIN_STATE_S) return;
    this.state = next;
    this.timeInState = 0;
    this.stateChanges += 1;
    if (next === "solid") this.assignLatticeSlots();
  }

  // -------------------------------------------------------------------------
  // Particles. Each state moves them differently.
  // -------------------------------------------------------------------------

  private moveParticles(players: readonly FloorPoint[], dt: number): void {
    if (dt === 0) return;
    const latticeGap = this.latticeGap();
    for (const particle of this.particles) {
      if (this.state === "gas") this.moveGas(particle, dt);
      else if (this.state === "liquid") this.moveLiquid(particle, players, dt);
      else this.moveSolid(particle, latticeGap, dt);

      particle.x += particle.vx * dt;
      particle.y += particle.vy * dt;
      this.bounceOffWalls(particle);
    }
  }

  /**
   * Gas: fly at one steady speed in nearly straight lines, and bounce off the
   * walls. Some fly over them instead, and wait outside.
   */
  private moveGas(particle: Particle, dt: number): void {
    if (this.isOutside(particle)) {
      particle.vx = 0;
      particle.vy = 0;
      return;
    }
    const wantedSpeed = this.presence === "empty" ? CALM_SPEED : GAS_SPEED;
    let speed = Math.hypot(particle.vx, particle.vy);
    let heading = speed > 1e-6 ? Math.atan2(particle.vy, particle.vx) : this.random() * 2 * Math.PI;
    heading += (this.random() - 0.5) * GAS_WOBBLE * Math.sqrt(dt);
    speed += (wantedSpeed - speed) * Math.min(1, SPEED_EASE_PER_S * dt);
    particle.vx = Math.cos(heading) * speed;
    particle.vy = Math.sin(heading) * speed;
  }

  /**
   * Liquid: each particle heads for a spot in a pool around the nearest
   * player. The spots slowly swirl, so the particles flow past each other.
   */
  private moveLiquid(particle: Particle, players: readonly FloorPoint[], dt: number): void {
    const centre = nearestTo(particle, players)?.point ?? this.crystalCentre;
    const angle = particle.poolAngle + this.time * particle.poolSwirl;
    this.headFor(
      particle,
      centre.x + Math.cos(angle) * particle.poolRadius,
      centre.y + Math.sin(angle) * particle.poolRadius,
      dt,
    );
  }

  /**
   * Solid: each particle is held in its place in a lattice (a honeycomb
   * pattern) around the middle of the group, and can only sway gently there.
   */
  private moveSolid(particle: Particle, latticeGap: number, dt: number): void {
    const slot = this.lattice[particle.latticeSlot] ?? { x: 0, y: 0 };
    // Each particle starts its sway at a different moment (its pool angle).
    const sway = particle.poolAngle + (this.time * 2 * Math.PI) / SOLID_SWAY_S;
    this.headFor(
      particle,
      this.crystalCentre.x + slot.x * latticeGap + Math.cos(sway) * SOLID_SWAY_M,
      this.crystalCentre.y + slot.y * latticeGap + Math.sin(sway) * SOLID_SWAY_M,
      dt,
    );
  }

  /** Glide towards a place: slower when nearly there, and never above GATHER_SPEED. */
  private headFor(particle: Particle, x: number, y: number, dt: number): void {
    let wantedX = (x - particle.x) * PULL_PER_S;
    let wantedY = (y - particle.y) * PULL_PER_S;
    const wantedSpeed = Math.hypot(wantedX, wantedY);
    if (wantedSpeed > GATHER_SPEED) {
      wantedX *= GATHER_SPEED / wantedSpeed;
      wantedY *= GATHER_SPEED / wantedSpeed;
    }
    const ease = Math.min(1, SPEED_EASE_PER_S * dt);
    particle.vx += (wantedX - particle.vx) * ease;
    particle.vy += (wantedY - particle.vy) * ease;
  }

  /** Past the edge by enough to be out of sight. */
  private isOutside({ x, y }: Particle): boolean {
    const { width, height } = this.floor;
    return x < -ESCAPE_M || y < -ESCAPE_M || x > width + ESCAPE_M || y > height + ESCAPE_M;
  }

  /** Keep particles on the floor, bouncing back like a ball off a wall. */
  private bounceOffWalls(particle: Particle): void {
    const { width, height } = this.floor;
    if (particle.escapes && this.presence === "group") {
      // It may be outside, or on its way back. Only stop it going any further.
      const past = ESCAPE_M * 1.2;
      particle.x = Math.min(Math.max(particle.x, -past), width + past);
      particle.y = Math.min(Math.max(particle.y, -past), height + past);
    } else {
      this.bounceBack(particle);
    }
    this.mendBrokenNumbers(particle);
  }

  private bounceBack(particle: Particle): void {
    const { width, height } = this.floor;
    if (particle.x < 0) {
      particle.x = Math.min(-particle.x, width);
      particle.vx = Math.abs(particle.vx);
    } else if (particle.x > width) {
      particle.x = Math.max(2 * width - particle.x, 0);
      particle.vx = -Math.abs(particle.vx);
    }
    if (particle.y < 0) {
      particle.y = Math.min(-particle.y, height);
      particle.vy = Math.abs(particle.vy);
    } else if (particle.y > height) {
      particle.y = Math.max(2 * height - particle.y, 0);
      particle.vy = -Math.abs(particle.vy);
    }
  }

  /** Last line of defence: never let a broken number escape. */
  private mendBrokenNumbers(particle: Particle): void {
    const { width, height } = this.floor;
    if (!Number.isFinite(particle.x) || !Number.isFinite(particle.y)) {
      particle.x = width / 2;
      particle.y = height / 2;
    }
    if (!Number.isFinite(particle.vx) || !Number.isFinite(particle.vy)) {
      particle.vx = 0;
      particle.vy = 0;
    }
  }

  /** The lattice gap, shrunk if the whole crystal wouldn't fit on the floor. */
  private latticeGap(): number {
    const lastSlot = this.lattice[this.lattice.length - 1];
    const crystalRadius = lastSlot ? Math.hypot(lastSlot.x, lastSlot.y) : 0;
    if (crystalRadius === 0) return LATTICE_GAP_M;
    const roomForRadius =
      (CRYSTAL_SHARE_OF_FLOOR * Math.min(this.floor.width, this.floor.height)) / 2;
    return Math.min(LATTICE_GAP_M, roomForRadius / crystalRadius);
  }

  /**
   * When the group freezes, give each lattice place to the closest free
   * particle, middle places first. Particles then only move a short way to
   * lock in, instead of all criss-crossing the floor.
   */
  private assignLatticeSlots(): void {
    const gap = this.latticeGap();
    const free = new Set(this.particles);
    this.lattice.forEach((slot, index) => {
      const place = {
        x: this.crystalCentre.x + slot.x * gap,
        y: this.crystalCentre.y + slot.y * gap,
      };
      let closest: Particle | undefined;
      let closestDistance = Infinity;
      for (const particle of free) {
        const distance = Math.hypot(particle.x - place.x, particle.y - place.y);
        if (distance < closestDistance) {
          closest = particle;
          closestDistance = distance;
        }
      }
      if (closest) {
        closest.latticeSlot = index;
        free.delete(closest);
      }
    });
  }
}

// ---------------------------------------------------------------------------
// The measuring rules, on their own so they're easy to test and explain.
// ---------------------------------------------------------------------------

/**
 * How close people are to each other, in metres: for each person, the
 * distance to their nearest neighbour; then the middle value (median) of
 * those. The median ignores one person standing off on their own, and works
 * the same for 2 people or 50. Needs at least 2 people.
 */
export function typicalGap(people: readonly FloorPoint[]): number {
  const gaps = people.map((person, i) => {
    let nearest = Infinity;
    people.forEach((other, j) => {
      if (i !== j) nearest = Math.min(nearest, Math.hypot(person.x - other.x, person.y - other.y));
    });
    return nearest;
  });
  return median(gaps);
}

/** Where the group freezes and boils (metres between neighbours). */
export interface Lines {
  solid: number;
  gas: number;
  hysteresis: number;
}

/**
 * The lines for this many people on this floor. With plenty of room they're
 * SOLID_BELOW_M and GAS_ABOVE_M. On a crowded floor both come closer,
 * because there isn't room to stand that far apart.
 */
export function linesFor(peopleCount: number, floor: FloorSize): Lines {
  const evenGap = evenGapFor(peopleCount, floor);
  const solid = Math.min(
    SOLID_BELOW_M,
    Math.max(SOLID_SHARE_OF_EVEN_GAP * evenGap, CLOSEST_SOLID_LINE_M),
  );
  const gas = Math.max(
    Math.min(GAS_ABOVE_M, GAS_SHARE_OF_EVEN_GAP * evenGap),
    solid + MIN_LIQUID_BAND_M,
  );
  return {
    solid,
    gas,
    hysteresis: Math.min(HYSTERESIS_M, HYSTERESIS_SHARE_OF_BAND * (gas - solid)),
  };
}

/** The gap if everyone stood on an even grid over the whole floor. */
function evenGapFor(peopleCount: number, floor: FloorSize): number {
  return Math.sqrt((floor.width * floor.height) / Math.max(peopleCount, 1));
}

/** The states this many people can get into. When it's packed, there's no room to be a gas. */
export function reachableStates(peopleCount: number, floor: FloorSize): MatterState[] {
  const { gas, hysteresis } = linesFor(peopleCount, floor);
  const furthest = REACHABLE_SHARE_OF_EVEN_GAP * evenGapFor(peopleCount, floor);
  return furthest > gas + hysteresis ? ["solid", "liquid", "gas"] : ["solid", "liquid"];
}

/**
 * The state for this gap, with hysteresis: the lines move a little away
 * from the current state, so it takes a clear move to change state.
 */
export function stateWithHysteresis(
  current: MatterState,
  gap: number,
  solidLine: number,
  gasLine: number,
  hysteresis: number = HYSTERESIS_M,
): MatterState {
  const toSolid = solidLine + (current === "solid" ? hysteresis : -hysteresis);
  const toGas = gasLine + (current === "gas" ? -hysteresis : hysteresis);
  if (gap < toSolid) return "solid";
  if (gap > toGas) return "gas";
  return "liquid";
}

/**
 * Places in a honeycomb lattice around (0, 0), for a gap of 1 between
 * neighbours, nearest the middle first. Rows are offset by half a gap,
 * like the cells in a honeycomb or the atoms in many crystals.
 */
export function hexLattice(count: number): FloorPoint[] {
  const rings = Math.ceil(Math.sqrt(count)) + 1;
  const places: FloorPoint[] = [];
  for (let row = -rings; row <= rings; row++) {
    for (let column = -rings; column <= rings; column++) {
      places.push({ x: column + row / 2, y: (row * Math.sqrt(3)) / 2 });
    }
  }
  places.sort((a, b) => Math.hypot(a.x, a.y) - Math.hypot(b.x, b.y) || a.y - b.y || a.x - b.x);
  return places.slice(0, count);
}

function median(values: number[]): number {
  const sorted = [...values].sort((a, b) => a - b);
  const half = Math.floor(sorted.length / 2);
  return sorted.length % 2 === 1 ? sorted[half]! : (sorted[half - 1]! + sorted[half]!) / 2;
}

function middle(points: readonly FloorPoint[]): FloorPoint {
  const sum = points.reduce((total, p) => ({ x: total.x + p.x, y: total.y + p.y }), { x: 0, y: 0 });
  return { x: sum.x / points.length, y: sum.y / points.length };
}

function nearestTo(
  from: FloorPoint,
  points: readonly FloorPoint[],
): { point: FloorPoint; distance: number } | null {
  let best: { point: FloorPoint; distance: number } | null = null;
  for (const point of points) {
    const distance = Math.hypot(point.x - from.x, point.y - from.y);
    if (!best || distance < best.distance) best = { point, distance };
  }
  return best;
}

function validFloor(floor: FloorSize): boolean {
  return (
    Number.isFinite(floor.width) &&
    Number.isFinite(floor.height) &&
    floor.width > 0 &&
    floor.height > 0
  );
}
