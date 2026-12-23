/**
 * The opening screen, shown when nobody is on the floor (SPEC.md G-5,
 * SH-15a). Footprints walk along the sides, as a hint that this is
 * played by walking.
 */
import { footprintsAt } from "../../footprints.ts";
import { BRAND, WEIGHT } from "../../theme.ts";
import { LINES } from "../host/host.ts";
import { PICTURES } from "../pictures.ts";
import type { Screen, ScreenView } from "../screens.ts";

export const attract: Screen = {
  heading: () => "Big Little AR Arcade",
  says: () => LINES.attract,
  pose: "talking",
  drawFloor(view) {
    const { paint, floor, unit } = view;
    const x = floor.x + floor.width / 2;
    drawFootprints(view);

    const logoHeight = unit * 0.28;
    paint.image(
      PICTURES.blscLogo.key,
      x,
      floor.y + unit * 0.02 + logoHeight / 2,
      logoHeight * paint.aspect(PICTURES.blscLogo.key),
      logoHeight,
    );
    paint.text("Step onto the floor", x, floor.y + floor.height * 0.54, {
      size: unit * 0.115,
      colour: BRAND.navy,
      wrap: floor.width * 0.56,
    });
    drawCredit(view, x, floor.y + floor.height * 0.87);
  },
};

function drawCredit({ paint, floor, unit }: ScreenView, x: number, y: number): void {
  const { key } = PICTURES.digitalIntent;
  const width = floor.width * 0.34;
  paint.image(key, x + width * 0.27, y, width, width / paint.aspect(key));
  paint.text("Built by", x - width * 0.52, y - unit * 0.005, {
    size: unit * 0.04,
    colour: BRAND.navy,
    weight: WEIGHT.bold,
  });
}

function drawFootprints({ paint, floor, unit, time }: ScreenView): void {
  const { key } = PICTURES.shoe;
  const length = unit * 0.07;
  for (const print of footprintsAt(time, floor.width / floor.height)) {
    paint.print(
      key,
      {
        x: floor.x + print.x * floor.width,
        y: floor.y + print.y * floor.height,
        angle: print.angle,
        // The picture is a left shoe, so mirror it for the right foot.
        mirrored: !print.left,
      },
      { width: length, height: length / paint.aspect(key) },
      BRAND.navy,
      print.strength,
    );
  }
}
