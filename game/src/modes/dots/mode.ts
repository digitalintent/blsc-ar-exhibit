/**
 * Dots: one dot for each person on the floor. The simplest possible mode,
 * and a template for real ones. Good for checking calibration: the dot
 * should be under your feet.
 */
import type { FloorPoint, FloorSize, ModeInfo, ModeLogic } from "../api.ts";

export const info: ModeInfo = {
  id: "dots",
  name: "Dots",
  category: "cooperative",
  description: "A dot follows everyone on the floor.",
  inLobby: false, // a template and a calibration check, not a game
};

export class DotsLogic implements ModeLogic {
  /** Where to draw a dot, in metres. */
  dots: FloorPoint[] = [];
  /** The most people seen at once since the mode started. */
  mostPeople = 0;

  update(people: readonly FloorPoint[], _dt: number, _floor: FloorSize): void {
    this.dots = people.map((person) => ({ ...person }));
    this.mostPeople = Math.max(this.mostPeople, people.length);
  }
}
