/**
 * The look every part of the game shares: BLSC's colours and the font.
 * Each mode adds its own palette in its `scene.ts` (a night sky for
 * Constellation, a lab bench for States of matter), but uses these for type
 * and anything branded.
 *
 * WHERE THESE COME FROM
 *
 * The exhibit belongs to the Big Little Science Centre, so it wears their
 * brand. The colours are sampled from the BLSC logo (the navy lettering and
 * the red microscope) and the yellow accent on blscs.org. Their website's
 * body font is Poppins, which is free (SIL Open Font License) and bundled
 * with the game, so it works with no internet. Their heading font (Acumin
 * Pro) is a paid Adobe font, so we use heavy Poppins for headings instead.
 * Replace these with values from BLSC's own brand guide when we get it.
 *
 * DESIGNING FOR A PROJECTOR IN A BRIGHT ROOM
 *
 * A projector can only add light. In BLSC's brightly lit room "black" on
 * screen is the white wall lit by the ceiling lights, so dark colours come
 * out as pale greys and thin lines vanish. What reads from 4 to 5 m away is
 * bright, saturated colour, thick shapes and big type. Keep dark areas for
 * backgrounds and give everything that matters plenty of light.
 */
import "@fontsource/poppins/latin-500.css";
import "@fontsource/poppins/latin-700.css";
import "@fontsource/poppins/latin-800.css";

/** BLSC brand colours, as Phaser colour numbers. */
export const BRAND = {
  /** The logo's lettering. */
  navy: 0x213e80,
  /** The darkest navy on blscs.org, for backgrounds. */
  deepNavy: 0x0b0d63,
  /** The logo's microscope. */
  red: 0xec321e,
  /** The bright accent on blscs.org. */
  yellow: 0xf7db02,
  white: 0xffffff,
  black: 0x000000,
  /** A light tint of the navy, for unfilled rings and rows. Not a logo colour. */
  paleNavy: 0xdce4f6,
} as const;

/** The font family for every piece of text on screen. */
export const FONT_FAMILY = "Poppins, sans-serif";

/** Font weights we bundle: body text, bold and headline. */
export const WEIGHT = { regular: "500", bold: "700", heavy: "800" } as const;

/** A colour number as CSS, for Phaser text: 0xf7db02 → "#f7db02". */
export function css(colour: number): string {
  return `#${colour.toString(16).padStart(6, "0")}`;
}

/** A text style in the house font. `weight` is one of `WEIGHT`. */
export function textStyle(
  colour: number,
  weight: (typeof WEIGHT)[keyof typeof WEIGHT] = WEIGHT.bold,
): { fontFamily: string; fontStyle: string; color: string; align: string } {
  return { fontFamily: FONT_FAMILY, fontStyle: weight, color: css(colour), align: "center" };
}

/** Longest we wait for the font before starting with a fallback. */
const FONT_WAIT_MS = 3000;

/**
 * Wait for the bundled font, so the first text Phaser draws uses it. Phaser
 * draws text once onto a canvas, and doesn't redraw when a font arrives
 * later, so text drawn before the font loads would stay in the fallback.
 * It never fails: if the font can't load we carry on without it.
 */
export async function loadFonts(fonts: FontFaceSet = document.fonts): Promise<void> {
  const loading = Promise.all(
    Object.values(WEIGHT).map((weight) => fonts.load(`${weight} 32px Poppins`)),
  ).then(() => undefined);
  const timeout = new Promise<void>((resolve) => setTimeout(resolve, FONT_WAIT_MS));
  try {
    await Promise.race([loading, timeout]);
  } catch (error) {
    console.warn("Could not load the game font, using a fallback:", error);
  }
}
