/**
 * Draws the camera picture with the corners and tape vision found on top
 * (SPEC.md P-4). The geometry is in `corners.ts`.
 */
import type { Corners, FrameSize, TapeMark } from "@blsc/contract";
import { cornerPreview, markFlags, previewSize, type Flag } from "./corners.ts";

/** Colours for the flags on tape vision saw, by how sure it was. */
const FLAG_COLOURS: Record<TapeMark["kind"], string> = {
  corner: "#5fd38a",
  unclear: "#ffb347",
  small: "#ff6b6b",
};

const element = (id: string) => document.getElementById(id) as unknown as SVGElement;

/** Show a picture (a data URL), or `emptyText` if there isn't one. Called for every new picture. */
export function drawPicture(url: string | undefined, frame: FrameSize, emptyText: string): void {
  const { width, height } = previewSize(frame);
  element("picture").setAttribute("viewBox", `0 0 ${width} ${height}`);
  const image = element("picture-image");
  if (url) image.setAttribute("href", url);
  else image.removeAttribute("href");
  element("picture-empty").textContent = url ? "" : emptyText;
}

/** Draw the corners found (if any), and numbered flags on the tape seen. */
export function drawMarks(
  corners: Corners | undefined,
  marks: readonly TapeMark[],
  frame: FrameSize,
): void {
  const { width, height } = previewSize(frame);
  const parts: SVGElement[] = [];
  if (corners) {
    const preview = cornerPreview(corners, frame);
    parts.push(
      svgElement("polygon", {
        points: preview.polygon,
        fill: "rgba(77, 163, 255, 0.25)",
        stroke: "#4da3ff",
        "stroke-width": 2,
      }),
    );
    for (const { x, y } of preview.points) {
      parts.push(svgElement("circle", { cx: x, cy: y, r: 4, fill: "#ffb347" }));
    }
  }
  for (const flag of markFlags(marks, frame)) parts.push(...flagShapes(flag, width, height));
  element("picture-marks").replaceChildren(...parts);
}

/** A ring round the tape with a numbered disc beside it, kept inside the picture. */
function flagShapes(flag: Flag, width: number, height: number): SVGElement[] {
  const colour = FLAG_COLOURS[flag.kind];
  const x = flag.x + (flag.x > width / 2 ? -17 : 17);
  const y = flag.y + (flag.y > height / 2 ? -13 : 13);
  const number = svgElement("text", {
    x,
    y: y + 4,
    fill: "#111",
    "font-size": 11,
    "font-weight": "bold",
    "text-anchor": "middle",
  });
  number.textContent = flag.label;
  return [
    svgElement("circle", {
      cx: flag.x,
      cy: flag.y,
      r: 8,
      fill: "none",
      stroke: colour,
      "stroke-width": 2.5,
    }),
    svgElement("circle", { cx: x, cy: y, r: 8, fill: colour }),
    number,
  ];
}

function svgElement(tag: string, attributes: Record<string, string | number>): SVGElement {
  const made = document.createElementNS("http://www.w3.org/2000/svg", tag);
  for (const [name, value] of Object.entries(attributes)) made.setAttribute(name, String(value));
  return made;
}
