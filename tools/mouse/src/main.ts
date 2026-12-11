/**
 * Mouse and touch stand-in for vision (SPEC.md D-1). Click or touch the
 * picture of the camera image to place people, and this page sends
 * `detections` messages just like vision does.
 *
 * The logic lives in floor.ts. This file only connects browser events,
 * drawing and the server connection to it.
 */
import { browserServerUrl, connect } from "@blsc/client";
import {
  FRAME,
  HIT_RADIUS,
  clearFloor,
  createFloor,
  detectionsMessage,
  pointerDown,
  pointerMove,
  pointerUp,
  toNormalized,
  type Point,
} from "./floor.ts";

/**
 * Real vision sends at the camera's rate (SPEC.md C-5), even when nobody is
 * there. The game treats silence as a lost camera, so we keep sending too.
 */
const SENDS_PER_SECOND = 30;

const canvas = document.querySelector<HTMLCanvasElement>("#image")!;
const statusLine = document.querySelector<HTMLElement>("#status")!;
const clearButton = document.querySelector<HTMLButtonElement>("#clear")!;
const context = canvas.getContext("2d")!;

const floor = createFloor();

const client = connect({
  url: browserServerUrl(window.location),
  component: "tool",
  name: "mouse",
  onConnectionChange: (connected) => {
    statusLine.textContent = connected
      ? "Connected to the server, sending detections"
      : "Server not reachable, retrying…";
    statusLine.className = connected ? "ok" : "problem";
  },
  getStatus: () => ({ ok: true, message: `${floor.people.length} people placed` }),
});

// send() just returns false while disconnected, so this never throws.
setInterval(
  () => client.send(detectionsMessage(floor, Date.now() / 1000)),
  1000 / SENDS_PER_SECOND,
);

// --- Pointer input -----------------------------------------------------------
// Pointer Events cover mouse, pen and every finger on a touchscreen, each with
// its own pointerId, so multi-touch needs no extra code.

function pointFrom(event: PointerEvent): Point {
  return toNormalized(event.clientX, event.clientY, canvas.getBoundingClientRect());
}

canvas.addEventListener("pointerdown", (event) => {
  event.preventDefault();
  // Keep receiving this pointer's moves even if it leaves the image.
  canvas.setPointerCapture(event.pointerId);
  pointerDown(floor, event, pointFrom(event));
  draw();
});

canvas.addEventListener("pointermove", (event) => {
  pointerMove(floor, event.pointerId, pointFrom(event));
  draw();
});

for (const type of ["pointerup", "pointercancel"] as const) {
  canvas.addEventListener(type, (event) => {
    pointerUp(floor, event.pointerId);
    draw();
  });
}

// Right-click removes a person, so the browser's menu would only get in the way.
canvas.addEventListener("contextmenu", (event) => event.preventDefault());

clearButton.addEventListener("click", () => {
  clearFloor(floor);
  draw();
});

// --- Drawing -----------------------------------------------------------------

function draw(): void {
  // Draw at the screen's real pixel density so circles stay sharp.
  const rect = canvas.getBoundingClientRect();
  const scale = window.devicePixelRatio || 1;
  canvas.width = Math.round(rect.width * scale);
  canvas.height = Math.round(rect.height * scale);

  context.fillStyle = "#e9e4d8"; // a light floor
  context.fillRect(0, 0, canvas.width, canvas.height);

  // The canvas keeps the frame's aspect ratio, so one scale fits both axes.
  const radius = (HIT_RADIUS / FRAME[0]) * canvas.width;
  for (const person of floor.people) {
    context.beginPath();
    context.arc(person.x * canvas.width, person.y * canvas.height, radius, 0, Math.PI * 2);
    context.fillStyle = person.whileTouching ? "#e07a1f" : "#2a6fdb";
    context.fill();
  }
}

new ResizeObserver(draw).observe(canvas);
