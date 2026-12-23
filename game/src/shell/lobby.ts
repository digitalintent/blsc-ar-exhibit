/**
 * The lobby's rules (SPEC.md SH-5, SH-6): where the game circles and the red
 * ring's spot go, and what the person wearing the ring is choosing.
 */
import type { FloorPoint, FloorSize } from "../calibration.ts";
import { Dwell, isIn, type Circle } from "./dwell.ts";
import { RedRing } from "./ring.ts";

export const GAME_RADIUS_METRES = 0.38;
export const SPOT_RADIUS_METRES = 0.2;
/** Smallest gap between game circles, so people can stand between them. */
const GAP_METRES = 0.3;
/** Room under each circle for its name. */
const LABEL_METRES = 0.35;
/** Room along the bottom of the floor for the ring's spot and its name. */
const SPOT_ROW_METRES = 0.7;

export interface LobbyPlaces {
  /** One circle per game shown, in lobby order. May be fewer than there are games. */
  games: Circle[];
  spot: Circle;
}

/** Lay out as many game circles as fit, in rows, with the ring's spot below. */
export function lobbyPlaces(gameCount: number, floor: FloorSize): LobbyPlaces {
  const gamesHeight = floor.height - SPOT_ROW_METRES;
  const width = 2 * GAME_RADIUS_METRES;
  const perRow = Math.max(1, Math.floor(floor.width / (width + GAP_METRES)));
  const mostRows = Math.max(1, Math.floor(gamesHeight / (width + LABEL_METRES)));
  const shown = Math.min(gameCount, perRow * mostRows);
  const rows = Math.ceil(shown / perRow);

  const games = Array.from({ length: shown }, (_, i): Circle => {
    const row = Math.floor(i / perRow);
    const inThisRow = row < rows - 1 ? perRow : shown - perRow * (rows - 1);
    return {
      x: (floor.width * ((i % perRow) + 0.5)) / inThisRow,
      // A little above the middle of its row, to leave room for the name.
      y: (gamesHeight * (row + 0.5)) / rows - 0.05,
      radius: GAME_RADIUS_METRES,
    };
  });
  const spot = { x: floor.width / 2, y: floor.height - 0.4, radius: SPOT_RADIUS_METRES };
  return { games, spot };
}

export class Lobby {
  readonly ring = new RedRing();
  private readonly dwells = new Map<string, Dwell>();

  /** How full a game's ring is, 0 to 1. */
  progress(id: string): number {
    return this.dwells.get(id)?.progress ?? 0;
  }

  /**
   * Call every frame with the people inside the tape.
   *
   * @param ids The games, in lobby order.
   * @param canChoose Whether there are enough people for this game.
   * @returns The game that was chosen, or null.
   */
  update(
    people: readonly FloorPoint[],
    ids: readonly string[],
    canChoose: (id: string) => boolean,
    floor: FloorSize,
    dt: number,
  ): string | null {
    const places = lobbyPlaces(ids.length, floor);
    this.ring.update(people, places.spot, dt);
    const { position, hasWearer } = this.ring;

    let chosen: string | null = null;
    places.games.forEach((circle, i) => {
      const id = ids[i]!;
      const dwell = this.dwells.get(id) ?? new Dwell();
      this.dwells.set(id, dwell);
      const standing = position !== null && hasWearer && isIn(position, circle) && canChoose(id);
      if (dwell.update(standing, dt)) chosen = id;
    });
    return chosen;
  }
}
