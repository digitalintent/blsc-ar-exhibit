/**
 * Draws the States of matter mode as a chemistry bench: a dark slate bench
 * with faint graph-paper lines, the particles, a ring on each player, a
 * thermometer, and the state's name in big letters with a short hint.
 *
 * - Particles take the state's colour: hot orange-red gas, blue liquid,
 *   icy white solid.
 * - Bonds are drawn between close particles: a tight lattice of lines in a
 *   solid, a few loose ones in a liquid, none in a gas. It shows the
 *   science rather than only naming it.
 * - The thermometer on the right rises as the players spread out (more
 *   space between particles means hotter), with marks where the substance
 *   freezes and boils.
 *
 * The picture often reaches the projector as a compressed video stream, a
 * moment late. So particles are small with empty bench between them, and
 * colours and bonds fade rather than flash.
 *
 * All the rules are in `mode.ts`. This file only draws, so the look can be
 * changed freely (SPEC.md section 3). Every colour and size is a constant
 * below.
 */
import type * as Phaser from "phaser";
import { ModeScene } from "../ModeScene.ts";
import type { ModeReport } from "../api.ts";
import {
  GAME_SECONDS,
  LATTICE_GAP_M,
  StatesOfMatterLogic,
  type MatterState,
  type Presence,
} from "./mode.ts";
import { BRAND, css, FONT_FAMILY, WEIGHT } from "../../theme.ts";

/** Colour, name and hint for each state. */
const LOOKS: Record<MatterState, { colour: number; name: string; hint: string }> = {
  gas: { colour: 0xff6a3d, name: "GAS", hint: "Move closer together to condense" },
  liquid: { colour: 0x3da5ff, name: "LIQUID", hint: "Huddle up to freeze, spread out to boil" },
  solid: { colour: 0xd8f4ff, name: "SOLID", hint: "Spread out to melt" },
};

/** What to say instead when there's nobody, or only one person, to be a substance. */
const PRESENCE_TEXT: Record<Exclude<Presence, "group">, { title: string; hint: string }> = {
  empty: { title: "STATES OF MATTER", hint: "Step onto the floor to begin" },
  alone: { title: "BRING A FRIEND!", hint: "One particle on its own can only be a gas" },
};

const BENCH_COLOUR = 0x132433;
const GRID_COLOUR = 0x5f8fb0;
const GRID_METRES = 0.5;
const PLAYER_COLOUR = BRAND.white;
const TEXT_SHADOW = "#0b1620";
const THERMOMETER_GLASS = 0xdfe9f2;
const THERMOMETER_MARK = 0x8fb4cf;

const PARTICLE_RADIUS_METRES = 0.016;
/** Never smaller than this on screen, or a low-quality stream loses them. */
const PARTICLE_MIN_PIXELS = 3;
const PLAYER_RING_METRES = 0.25;
/** Particles closer than this are joined by a bond: solids and liquids. */
const SOLID_BOND_METRES = LATTICE_GAP_M * 1.3;
const LIQUID_BOND_METRES = LATTICE_GAP_M * 1.1;
/** How long the colour takes to change with the state, in seconds. A slow fade, not a flash. */
const COLOUR_FADE_SECONDS = 0.7;
/** How quickly the thermometer catches up with the players, per second. */
const THERMOMETER_EASE = 1.5;

export default class StatesOfMatterScene extends ModeScene {
  private logic!: StatesOfMatterLogic;
  private graphics!: Phaser.GameObjects.Graphics;
  private title!: Phaser.GameObjects.Text;
  private hint!: Phaser.GameObjects.Text;
  /** Thermometer level, 0 (cold) to 1 (hot), eased so it moves smoothly. */
  private level = 1;
  /** The colour on screen, fading towards the state's colour. */
  private colour: Rgb = toRgb(LOOKS.gas.colour);

  create(): void {
    this.logic = new StatesOfMatterLogic();
    this.graphics = this.add.graphics();
    const font = { fontFamily: FONT_FAMILY, fontStyle: WEIGHT.heavy, color: "#ffffff" };
    this.title = this.add.text(0, 0, "", font).setOrigin(0.5, 0);
    this.hint = this.add.text(0, 0, "", { ...font, fontStyle: WEIGHT.bold }).setOrigin(0.5, 0);
    this.level = 1;
    this.colour = toRgb(LOOKS.gas.colour);
  }

  protected override report(): ModeReport {
    const left = Math.max(GAME_SECONDS - this.logic.time, 0);
    return {
      time: { left, total: GAME_SECONDS },
      hostLine: this.logic.presence === "alone" ? "Bring a friend!" : "Move closer, or spread out!",
      ...(left <= 0 && { finished: { heading: "Great mixing!" } }),
    };
  }

  updateMode(dt: number): void {
    this.logic.update(this.people, dt, this.floorSize);
    const look = LOOKS[this.logic.state];

    const colour = this.fadeColour(look.colour, dt);

    this.graphics.clear();
    this.drawBench();
    this.drawBonds(colour);
    this.drawParticles(colour);
    this.drawPlayers();
    this.drawThermometer(dt, colour);
    this.drawText(look);
  }

  private fadeColour(target: number, dt: number): number {
    const share = 1 - Math.exp(-dt / COLOUR_FADE_SECONDS);
    const goal = toRgb(target);
    this.colour = this.colour.map((now, i) => now + (goal[i]! - now) * share) as Rgb;
    const [red, green, blue] = this.colour.map(Math.round) as Rgb;
    return (red << 16) | (green << 8) | blue;
  }

  /** A dark bench with faint graph-paper lines every half metre. */
  private drawBench(): void {
    const g = this.graphics;
    const floor = this.floorOnScreen();
    g.fillStyle(BENCH_COLOUR, 1);
    g.fillRect(floor.x, floor.y, floor.width, floor.height);
    g.lineStyle(1, GRID_COLOUR, 0.1);
    const step = this.metresToPixels(GRID_METRES);
    if (step < 4) return;
    for (let x = floor.x + step; x < floor.x + floor.width; x += step) {
      g.lineBetween(x, floor.y, x, floor.y + floor.height);
    }
    for (let y = floor.y + step; y < floor.y + floor.height; y += step) {
      g.lineBetween(floor.x, y, floor.x + floor.width, y);
    }
  }

  /** Lines between close particles: the bonds that hold solids and liquids together. */
  private drawBonds(colour: number): void {
    const state = this.logic.state;
    if (state === "gas" || this.logic.presence !== "group") return;
    const reach = state === "solid" ? SOLID_BOND_METRES : LIQUID_BOND_METRES;
    const reach2 = reach * reach;
    const particles = this.logic.particles;
    const thickness = Math.max(this.metresToPixels(0.006), 1.5);
    const strongest = state === "solid" ? 0.45 : 0.35;
    for (let i = 0; i < particles.length; i++) {
      const a = particles[i]!;
      for (let j = i + 1; j < particles.length; j++) {
        const b = particles[j]!;
        const dx = a.x - b.x;
        const dy = a.y - b.y;
        const distance2 = dx * dx + dy * dy;
        if (distance2 > reach2) continue;
        // Bonds fade in as particles come close, so they don't blink on and off.
        const closeness = Math.min(1, 3 * (1 - Math.sqrt(distance2) / reach));
        this.graphics.lineStyle(thickness, colour, strongest * closeness);
        const from = this.toScreen(a);
        const to = this.toScreen(b);
        this.graphics.lineBetween(from.x, from.y, to.x, to.y);
      }
    }
  }

  /** Each particle as a small solid dot. A calm empty floor is drawn dimmer. */
  private drawParticles(colour: number): void {
    const g = this.graphics;
    const alpha = this.logic.presence === "empty" ? 0.5 : 1;
    const radius = Math.max(PARTICLE_MIN_PIXELS, this.metresToPixels(PARTICLE_RADIUS_METRES));
    g.fillStyle(colour, alpha);
    for (const particle of this.logic.particles) {
      const { x, y } = this.toScreen(particle);
      g.fillCircle(x, y, radius);
    }
  }

  /**
   * A soft ring on each player, so they can see themselves among the
   * particles. It's faint because it trails behind them by the stream's delay.
   */
  private drawPlayers(): void {
    const ring = this.metresToPixels(PLAYER_RING_METRES);
    this.graphics.lineStyle(Math.max(this.metresToPixels(0.02), 3), PLAYER_COLOUR, 0.45);
    for (const person of this.people) {
      const { x, y } = this.toScreen(person);
      this.graphics.strokeCircle(x, y, ring);
    }
  }

  /**
   * A thermometer down the right of the bench. The further apart the
   * players are, the hotter, with marks at the freezing and boiling lines.
   */
  private drawThermometer(dt: number, colour: number): void {
    const g = this.graphics;
    const floor = this.floorOnScreen();
    const { gap, solidLine, gasLine } = this.logic;
    const top = gasLine * 1.5; // the gap at the top of the scale
    const target = this.logic.presence === "group" ? clamp01(gap / top) : 1;
    this.level += (target - this.level) * Math.min(1, THERMOMETER_EASE * dt);

    const width = Math.max(floor.width * 0.025, 8);
    const x = floor.x + floor.width - width * 2.2;
    const yTop = floor.y + floor.height * 0.32;
    const yBottom = floor.y + floor.height * 0.86;
    const bulb = width * 1.1;
    const height = yBottom - yTop;

    // A patch of bench behind it, so particles flying past don't hide it.
    g.fillStyle(BENCH_COLOUR, 0.85);
    g.fillRoundedRect(
      x - width * 1.6,
      yTop - width * 1.2,
      width * 3.2,
      yBottom - yTop + bulb * 2.2 + width * 1.2,
      width,
    );

    // Glass tube and bulb.
    g.fillStyle(THERMOMETER_GLASS, 0.2);
    g.fillRoundedRect(x - width / 2, yTop - width / 2, width, height + width / 2, width / 2);
    g.fillCircle(x, yBottom + bulb * 0.6, bulb);

    // Liquid inside, in the state's colour.
    const fill = height * this.level;
    g.fillStyle(colour, 1);
    g.fillRect(x - width * 0.3, yBottom - fill, width * 0.6, fill);
    g.fillCircle(x, yBottom + bulb * 0.6, bulb * 0.75);

    // Freezing and boiling marks.
    g.lineStyle(Math.max(width * 0.15, 2), THERMOMETER_MARK, 0.9);
    for (const line of [solidLine, gasLine]) {
      const y = yBottom - height * clamp01(line / top);
      g.lineBetween(x - width * 1.1, y, x - width * 0.6, y);
    }
  }

  private drawText(look: (typeof LOOKS)[MatterState]): void {
    const { width, height } = this.scale;
    const presence = this.logic.presence;
    const words =
      presence === "group" ? { title: look.name, hint: look.hint } : PRESENCE_TEXT[presence];

    // Big enough to read across a room, but never wider than the floor.
    const floorWidth = this.floorOnScreen().width;
    const titleSize = Math.round(Math.min(floorWidth * 0.085, height * 0.1));
    this.title
      .setText(words.title)
      .setFontSize(titleSize)
      .setColor(presence === "empty" ? "#ffffff" : css(look.colour))
      .setStroke(TEXT_SHADOW, Math.max(4, titleSize / 10))
      .setPosition(width / 2, height * 0.04);

    const hintSize = Math.round(titleSize * 0.4);
    this.hint
      .setText(words.hint)
      .setFontSize(hintSize)
      .setStroke(TEXT_SHADOW, Math.max(3, hintSize / 6))
      .setWordWrapWidth(floorWidth * 0.9)
      .setAlign("center")
      .setPosition(width / 2, height * 0.04 + titleSize * 1.15);
  }
}

/** Red, green and blue, each 0 to 255. */
type Rgb = [number, number, number];

function toRgb(colour: number): Rgb {
  return [(colour >> 16) & 255, (colour >> 8) & 255, colour & 255];
}

function clamp01(value: number): number {
  return Math.min(Math.max(Number.isFinite(value) ? value : 0, 0), 1);
}
