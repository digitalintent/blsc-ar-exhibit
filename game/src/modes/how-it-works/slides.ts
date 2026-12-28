/**
 * The words of how it works, one entry per slide (SPEC.md SH-17). Edit freely:
 * nothing else depends on the wording. "I" is always the computer, and the
 * camera is its eye.
 *
 * The heading is what a child reads or hears. The words under the picture say
 * a little more, for older children and parents, and usually give something to
 * try. Two short lines fit; "\n" starts a new line.
 */

/** The three parts, shown as small pictures along the bottom. */
export type Part = "camera" | "computer" | "projector";
export const PARTS: readonly Part[] = ["camera", "computer", "projector"];

export type SlideId =
  "camera" | "cable" | "corners" | "empty" | "changed" | "dots" | "projector" | "loop";

export interface Slide {
  id: SlideId;
  part: Part;
  heading: string;
  words: string;
}

export const SLIDES: readonly Slide[] = [
  {
    id: "camera",
    part: "camera",
    heading: "Look up! That camera is my eye.",
    words: "It looks down at the floor and takes lots of\npictures every second. Give it a wave!",
  },
  {
    id: "cable",
    part: "camera",
    heading: "Follow my cable. Where does it go?",
    words:
      "The pictures travel to a computer. That's my brain!\nIt uses them to play, and never saves them.",
  },
  {
    id: "corners",
    part: "computer",
    heading: "First, I find my 4 corners.",
    words: "The tape on the floor shows me where to look.\nTry standing on a corner!",
  },
  {
    id: "empty",
    part: "computer",
    heading: "Next, I learn the empty floor.",
    words: "I remember how it looks with nobody on it.\nThen I compare that with what I see now.",
  },
  {
    id: "changed",
    part: "computer",
    heading: "What's different? You are!",
    words:
      "Anything that matches the empty floor turns dark.\nWhat's left is you. Wave, stretch, crouch!",
  },
  {
    id: "dots",
    part: "computer",
    heading: "Then I turn each shape into a dot.",
    words: "Does my number always match how many people\nare here? What could you do to change it?",
  },
  {
    id: "projector",
    part: "projector",
    heading: "I turn the dots into a game!",
    words:
      "Then I send it through wires in the walls\nto the projector up behind you. Can you spot it?",
  },
  {
    id: "loop",
    part: "projector",
    heading: "And that's how it works!",
    words: "Camera, computer, projector, again and again.\nMove around: the stars are you!",
  },
];

/** Labels inside the pictures. */
export const LABELS = {
  emptyFloor: "Empty floor",
  now: "Now",
  count: "People I see",
} as const;
