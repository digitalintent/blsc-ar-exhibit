/**
 * Draws Star hop. It looks just like Constellation, so `SkyScene` in
 * `../constellation/scene.ts` does the drawing and the sounds: a star's ring fills while
 * someone stands on it, lit stars stay gold and join up, and a finished
 * constellation zooms out. Only the rules and the words are different.
 */
import type { ModeReport } from "../api.ts";
import { SkyScene } from "../constellation/scene.ts";
import { drawGoalPicture } from "../constellation/picture.ts";
import { GAME_SECONDS, StarHopLogic } from "./mode.ts";

export default class StarHopScene extends SkyScene<StarHopLogic> {
  protected override makeLogic(): StarHopLogic {
    return new StarHopLogic();
  }

  protected override report(): ModeReport {
    const { finished, phase, secondsLeft, starsLit } = this.logic;
    return {
      goal: { small: "Step on", big: "every star", picture: drawGoalPicture },
      time: { left: secondsLeft, total: GAME_SECONDS },
      celebrating: phase === "celebrating",
      score: { label: "Stars", value: starsLit },
      hostLine: phase === "celebrating" ? "You did it!" : "Light them one by one!",
      result:
        starsLit === 0 ? "Lovely stars!" : `${starsLit} ${starsLit === 1 ? "star" : "stars"} lit!`,
      finished,
    };
  }
}
