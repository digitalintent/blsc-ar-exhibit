/**
 * The sounds the game plays (issue 61), each from one of the drafts in
 * `game/sounds/`. To swap wood for glass, change the file name here.
 *
 * Three moments are silent on purpose: the red ring going back to its spot,
 * standing on a game that needs more people, and waiting for a friend.
 */
import hello from "../../sounds/01-hello/wood.mp3";
import filling from "../../sounds/02-filling/wood.mp3";
import chosen from "../../sounds/03-chosen/wood.mp3";
import chooser from "../../sounds/04-chooser/glass.mp3";
import introConstellation from "../../sounds/07-intro-constellation/glass.mp3";
import introStates from "../../sounds/07-intro-states/wood.mp3";
import hurry from "../../sounds/08-hurry/wood.mp3";
import comeBack from "../../sounds/09-come-back/glass.mp3";
import carryOn from "../../sounds/10-carry-on/glass.mp3";
import wellDone from "../../sounds/11-well-done/wood.mp3";
import topSpot from "../../sounds/12-top-spot/wood.mp3";
import newStars from "../../sounds/13-new-stars/glass.mp3";
import starLit from "../../sounds/14-star-lit/glass-notes.mp3";
import hold from "../../sounds/15-hold/glass.mp3";
import complete from "../../sounds/16-complete/glass.mp3";
import newTarget from "../../sounds/17-new-target/glass.mp3";
import solid from "../../sounds/18-solid/wood.mp3";
import liquid from "../../sounds/18-liquid/wood.mp3";
import gas from "../../sounds/18-gas/glass.mp3";
import holding from "../../sounds/19-holding/wood.mp3";
import roundMade from "../../sounds/20-round-made/wood.mp3";
import soClose from "../../sounds/21-so-close/glass.mp3";

/** Each sound's name in the code, and its file. */
export const SOUNDS = {
  hello,
  filling,
  chosen,
  chooser,
  introConstellation,
  introStates,
  hurry,
  comeBack,
  carryOn,
  wellDone,
  topSpot,
  newStars,
  starLit,
  hold,
  complete,
  newTarget,
  solid,
  liquid,
  gas,
  holding,
  roundMade,
  soClose,
} as const;

export type SoundName = keyof typeof SOUNDS;

/** Mode id → the sound for its intro. A mode that isn't here has a silent one. */
export const INTRO_SOUNDS: Readonly<Record<string, SoundName>> = {
  constellation: "introConstellation",
  "star-hop": "introConstellation",
  "states-of-matter": "introStates",
};
