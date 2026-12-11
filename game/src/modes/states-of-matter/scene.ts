/**
 * Draws the States of matter mode: the particles, a ring on each player,
 * and the state's name in big letters with a hint underneath.
 *
 * All the rules are in `mode.ts`. This file only draws, so the look can be
 * changed freely (SPEC.md section 3).
 */
import type * as Phaser from "phaser";
import { ModeScene } from "../ModeScene.ts";
import { StatesOfMatterLogic, type MatterState, type Presence } from "./mode.ts";

/** Colour, name and hint for each state. Hot gas is orange, liquid blue, solid icy white. */
const LOOKS: Record<MatterState, { colour: number; css: string; name: string; hint: string }> = {
  gas: {
    colour: 0xff8a3d,
    css: "#ff8a3d",
    name: "GAS",
    hint: "Move closer together to condense into a liquid",
  },
  liquid: {
    colour: 0x3da5ff,
    css: "#3da5ff",
    name: "LIQUID",
    hint: "Huddle up to freeze solid, or spread out to boil",
  },
  solid: {
    colour: 0xd8f4ff,
    css: "#d8f4ff",
    name: "SOLID",
    hint: "Spread out to melt",
  },
};

/** What to say instead when there's nobody, or only one person, to be a substance. */
const PRESENCE_TEXT: Record<Exclude<Presence, "group">, { title: string; hint: string }> = {
  empty: { title: "STATES OF MATTER", hint: "Step onto the floor to begin" },
  alone: { title: "BRING A FRIEND!", hint: "One particle on its own can only be a gas" },
};

const PARTICLE_RADIUS_METRES = 0.045;
const PLAYER_RING_METRES = 0.25;
const PLAYER_COLOUR = 0xffffff;
const OUTLINE_COLOUR = 0x333333;
/** How long the title grows and shrinks after a change of state, in seconds. */
const POP_SECONDS = 0.4;

export default class StatesOfMatterScene extends ModeScene {
  private logic!: StatesOfMatterLogic;
  private graphics!: Phaser.GameObjects.Graphics;
  private title!: Phaser.GameObjects.Text;
  private hint!: Phaser.GameObjects.Text;

  create(): void {
    this.logic = new StatesOfMatterLogic();
    this.graphics = this.add.graphics();
    const font = { fontFamily: "sans-serif", fontStyle: "bold", color: "#ffffff" };
    this.title = this.add.text(0, 0, "", font).setOrigin(0.5, 0);
    this.hint = this.add.text(0, 0, "", { ...font, fontStyle: "normal" }).setOrigin(0.5, 0);
  }

  updateMode(dt: number): void {
    this.logic.update(this.people, dt, this.floorSize);
    const look = LOOKS[this.logic.state];

    this.graphics.clear();
    const floor = this.floorOnScreen();
    this.graphics.lineStyle(2, OUTLINE_COLOUR, 1);
    this.graphics.strokeRect(floor.x, floor.y, floor.width, floor.height);

    // Particles. A calm empty floor is drawn dimmer.
    const alpha = this.logic.presence === "empty" ? 0.5 : 1;
    const radius = Math.max(2, this.metresToPixels(PARTICLE_RADIUS_METRES));
    this.graphics.fillStyle(look.colour, alpha);
    for (const particle of this.logic.particles) {
      const { x, y } = this.toScreen(particle);
      this.graphics.fillCircle(x, y, radius);
    }

    // A ring on each player, so they can see themselves among the particles.
    this.graphics.lineStyle(3, PLAYER_COLOUR, 0.8);
    const ring = this.metresToPixels(PLAYER_RING_METRES);
    for (const person of this.people) {
      const { x, y } = this.toScreen(person);
      this.graphics.strokeCircle(x, y, ring);
    }

    this.drawText(look);
  }

  private drawText(look: (typeof LOOKS)[MatterState]): void {
    const { width, height } = this.scale;
    const presence = this.logic.presence;
    const words =
      presence === "group" ? { title: look.name, hint: look.hint } : PRESENCE_TEXT[presence];

    // Big enough to read across a room on a projector.
    const titleSize = Math.round(Math.min(width * 0.12, height * 0.14));
    const pop = Math.max(0, 1 - this.logic.timeInState / POP_SECONDS);
    this.title
      .setText(words.title)
      .setFontSize(titleSize)
      .setColor(presence === "empty" ? "#ffffff" : look.css)
      .setStroke("#000000", Math.max(4, titleSize / 10))
      .setScale(1 + 0.25 * pop)
      .setPosition(width / 2, height * 0.04);

    const hintSize = Math.round(titleSize * 0.3);
    this.hint
      .setText(words.hint)
      .setFontSize(hintSize)
      .setStroke("#000000", Math.max(3, hintSize / 8))
      .setWordWrapWidth(width * 0.9)
      .setAlign("center")
      .setPosition(width / 2, height * 0.04 + titleSize * 1.15);
  }
}
