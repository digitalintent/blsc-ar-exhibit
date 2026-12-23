/**
 * The host: the character who speaks for the exhibit (SPEC.md SH-15).
 *
 * Everything about it is in this folder. To change the animal, replace the
 * three pictures, keeping their shape (240 × 170). To change what it says,
 * edit LINES. The axolotl is a placeholder until BLSC agrees on a character.
 *
 * Keep lines friendly and short, up to about eight words. The host
 * encourages and never scolds. "\n" starts a new line.
 */
import asleep from "./asleep.svg";
import happy from "./happy.svg";
import talking from "./talking.svg";

export type Pose = "talking" | "happy" | "asleep";

export const POSES: Record<Pose, string> = { talking, happy, asleep };

/** The pictures' height divided by their width. */
export const HOST_ASPECT = 170 / 240;

export const LINES = {
  attract: "Come and play!",
  tutorial: "Walk around!\nThen stand\nin the circle.",
  tutorialWithoutCircles: "Walk around and watch your dot!",
  lobbyGetRing: "Grab the red ring,\nthen stand\non a game!",
  lobbyChoose: "You've got the ring!\nStand on a game.",
  lobbyWithoutCircles: "Get ready!\nHere comes a game.",
  intro: "Ready?",
  playing: "Have fun!",
  leaving: "Come back!\nYour game is waiting.",
  wrapUp: "Great work, everyone!",
  wrapUpTeam: (team: string) => `Great work,\nTeam ${team}!`,
  cameraLost: "I can't see the floor. Back soon!",
} as const;
