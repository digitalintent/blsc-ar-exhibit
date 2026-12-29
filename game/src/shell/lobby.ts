/**
 * The lobby's rules (SPEC.md SH-5, SH-6): where the game circles and the red
 * ring's spot go, and what the person wearing the ring is choosing.
 */
import type { FloorPoint, FloorSize } from "../calibration.ts";
import { Dwell, isIn, type Circle } from "./dwell.ts";
import { RedRing } from "./ring.ts";

export const GAME_RADIUS_METRES = 0.38;
/** On a small floor they shrink to fit more in a row, but no smaller than this. */
export const SMALLEST_GAME_RADIUS_METRES = 0.26;
export const SPOT_RADIUS_METRES = 0.2;
/** Smallest gap between game circles, so people can stand between them. */
const GAP_METRES = 0.3;
/** The same, once they've shrunk. */
const SMALLEST_GAP_METRES = 0.21;
/** Room under each circle for its name. */
const LABEL_METRES = 0.35;
/** Room along the bottom of the floor for the ring's spot and its name. */
const SPOT_ROW_METRES = 0.7;
/** How far the middle of a circle beside the ring's spot is from the bottom of the floor. */
const BESIDE_SPOT_METRES = 0.47;

export interface LobbyPlaces {
  /** One circle per game shown, in lobby order. May be fewer than there are games. */
  games: Circle[];
  spot: Circle;
}

/**
 * Lay out the game circles in rows, with the ring's spot below. If they don't
 * all fit, they shrink a little. If they still don't, the last two go in the
 * bottom corners, beside the ring's spot. Any more than that aren't shown.
 */
export function lobbyPlaces(gameCount: number, floor: FloorSize): LobbyPlaces {
  const gamesHeight = floor.height - SPOT_ROW_METRES;
  const mostRows = (radius: number) =>
    Math.max(1, Math.floor(gamesHeight / (2 * radius + LABEL_METRES)));
  const mostPerRow = (radius: number, gap: number) =>
    Math.max(1, Math.floor(floor.width / (2 * radius + gap)));

  let radius = GAME_RADIUS_METRES;
  let perRow = mostPerRow(radius, GAP_METRES);
  if (gameCount > perRow * mostRows(radius)) {
    perRow = mostPerRow(SMALLEST_GAME_RADIUS_METRES, SMALLEST_GAP_METRES);
    const widest = (floor.width / perRow - SMALLEST_GAP_METRES) / 2;
    radius = Math.min(Math.max(widest, SMALLEST_GAME_RADIUS_METRES), GAME_RADIUS_METRES);
  }
  const spot = { x: floor.width / 2, y: floor.height - 0.4, radius: SPOT_RADIUS_METRES };
  const shown = Math.min(gameCount, perRow * mostRows(radius));
  const corners = besideSpot(gameCount - shown, spot, floor);
  const rows = Math.ceil(shown / perRow);

  const games = Array.from({ length: shown }, (_, i): Circle => {
    const row = Math.floor(i / perRow);
    const inThisRow = row < rows - 1 ? perRow : shown - perRow * (rows - 1);
    return {
      x: (floor.width * ((i % perRow) + 0.5)) / inThisRow,
      // A little above the middle of its row, to leave room for the name.
      y: (gamesHeight * (row + 0.5)) / rows - 0.05,
      radius,
    };
  });
  return { games: [...games, ...corners], spot };
}

/** Up to two small circles either side of the ring's spot, if the floor is wide enough. */
function besideSpot(count: number, spot: Circle, floor: FloorSize): Circle[] {
  const radius = SMALLEST_GAME_RADIUS_METRES;
  const fromSpot = spot.radius + SMALLEST_GAP_METRES + radius;
  const roomToEdge = floor.width / 2 - fromSpot - radius;
  if (roomToEdge <= 0) return [];
  // Some of the spare room goes between the circle and the spot.
  const away = fromSpot + roomToEdge * 0.3;
  const y = floor.height - BESIDE_SPOT_METRES;
  const right = { x: spot.x + away, y, radius };
  const left = { x: spot.x - away, y, radius };
  if (count <= 0) return [];
  return count === 1 ? [right] : [left, right];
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
