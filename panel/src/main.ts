/**
 * The operator panel page (SPEC.md 7.4). This file only connects the page to
 * the server and to the DOM; the decisions live in the other files, which
 * have tests.
 *
 * Security: everything from the network is shown with textContent or as an
 * attribute value, never with innerHTML.
 *
 * Privacy (P-6): camera-derived images (explain frames) only reach this page
 * after login, and the page only shows them while logged in.
 */
import { browserServerUrl, connect, type Client } from "@blsc/client";
import type { Corners, ExhibitSettings, Message } from "@blsc/contract";
import {
  controlStates,
  detectorChoices,
  modeChoices,
  type Choice,
  type Control,
} from "./controls.ts";
import {
  cornerPreview,
  DEFAULT_FRAME,
  describeCorners,
  describeMarks,
  explainImageUrl,
  markFlags,
  previewSize,
  type Flag,
  type TapeMark,
} from "./corners.ts";
import { isLoggedIn, LOGGED_OUT, loginLabel, nextLogin, type LoginEvent } from "./login.ts";
import * as send from "./messages.ts";
import {
  changedSettings,
  FLOOR_ROTATION_CHOICES,
  LIVE_IMAGE_CHOICES,
  readForm,
  toForm,
  TRACK_POINT_CHOICES,
  type FieldName,
  type SettingsForm,
} from "./settings.ts";
import { NOTHING_CONNECTED, overview, statusRows, type Overview } from "./status.ts";

/** How long to wait for vision to answer "find corners". */
const CORNERS_TIMEOUT_MS = 10_000;

// ---------------------------------------------------------------------------
// What the page knows. Everything shown is drawn from these.

let serverConnected = false;
let view: Overview = NOTHING_CONNECTED;
let login = LOGGED_OUT;
let settings: ExhibitSettings | undefined;
/** True once staff have typed in the settings form and not saved yet. */
let settingsEdited = false;
/** Corners vision found, waiting for staff to accept or reject them. */
let pendingCorners: Corners | undefined;
/** The tape vision saw, if it couldn't find all four corners or had to guess. */
let tapeMarks: TapeMark[] = [];
let cornersTimer: ReturnType<typeof setTimeout> | undefined;
/** The latest how-it-works picture, as a data URL. Only kept while logged in. */
let explainUrl: string | undefined;
let explainFrameSize = DEFAULT_FRAME;

// ---------------------------------------------------------------------------
// Page elements.

const $ = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T;

const page = {
  server: $("server"),
  loginState: $("login-state"),
  notice: $("notice"),
  status: $("status"),
  gameReason: $("game-reason"),
  modes: $("modes"),
  modesEmpty: $("modes-empty"),
  resetMode: $<HTMLButtonElement>("reset-mode"),
  explainToggle: $<HTMLButtonElement>("explain-toggle"),
  visionReason: $("vision-reason"),
  detectors: $("detectors"),
  detectorsEmpty: $("detectors-empty"),
  relearn: $<HTMLButtonElement>("relearn"),
  findCorners: $<HTMLButtonElement>("find-corners"),
  cornersMessage: $("corners-message"),
  cornersResult: $("corners-result"),
  cornersSvg: document.getElementById("corners-svg") as unknown as SVGSVGElement,
  cornersList: $("corners-list"),
  cornersButtons: $("corners-buttons"),
  cornersPictureHint: $("corners-picture-hint"),
  acceptCorners: $<HTMLButtonElement>("accept-corners"),
  rejectCorners: $<HTMLButtonElement>("reject-corners"),
  loginForm: $<HTMLFormElement>("login-form"),
  password: $<HTMLInputElement>("password"),
  loginMessage: $("login-message"),
  logout: $<HTMLButtonElement>("logout"),
  explainSection: $("explain-section"),
  explainImage: $<HTMLImageElement>("explain-image"),
  explainEmpty: $("explain-empty"),
  settingsSection: $("settings-section"),
  settingsForm: $<HTMLFormElement>("settings-form"),
  settingsMessage: $("settings-message"),
  liveImage: $<HTMLSelectElement>("live_image"),
  floorRotation: $<HTMLSelectElement>("floor_rotation"),
  trackPoint: $<HTMLSelectElement>("track_point"),
};

for (const choice of LIVE_IMAGE_CHOICES) {
  const option = document.createElement("option");
  option.value = choice.value;
  option.textContent = choice.label;
  page.liveImage.append(option);
}
for (const choice of FLOOR_ROTATION_CHOICES) {
  const option = document.createElement("option");
  option.value = String(choice.value);
  option.textContent = choice.label;
  page.floorRotation.append(option);
}
for (const choice of TRACK_POINT_CHOICES) {
  const option = document.createElement("option");
  option.value = choice.value;
  option.textContent = choice.label;
  page.trackPoint.append(option);
}

// ---------------------------------------------------------------------------
// The connection.

let client: Client = start();

function start(): Client {
  // After logging out we replace the client. Events still arriving from the
  // old one are ignored.
  const isCurrent = () => client === started;
  const started: Client = connect({
    url: browserServerUrl(window.location),
    component: "panel",
    onConnectionChange: (connected) => {
      if (!isCurrent()) return;
      serverConnected = connected;
      if (!connected) view = NOTHING_CONNECTED;
      updateLogin({ type: connected ? "connected" : "disconnected" });
      render();
    },
    onMessage: (message) => {
      if (isCurrent()) receive(message);
    },
  });
  return started;
}

function receive(message: Message): void {
  switch (message.type) {
    case "connections":
      view = overview(message);
      break;
    case "auth_result":
      updateLogin({ type: "auth_result", ok: message.ok, message: message.message });
      break;
    case "settings":
      settings = message.settings;
      if (!settingsEdited) fillSettingsForm(settings);
      break;
    case "corners_result":
      clearTimeout(cornersTimer);
      pendingCorners = message.corners ?? undefined;
      tapeMarks = message.marks ?? [];
      page.cornersMessage.textContent = message.corners
        ? (message.message ?? "Check the corners sit on the tape, then accept or reject.")
        : `No corners found: ${message.message ?? "no reason given"}`;
      break;
    case "explain_frame":
      // The server only sends these after login. Check anyway (P-6).
      if (!isLoggedIn(login)) return;
      explainUrl = explainImageUrl(message);
      explainFrameSize = message.frame;
      break;
    case "error":
      showNotice(`The server said: ${message.message}`);
      break;
    default:
      return; // Other messages are for other components.
  }
  render();
}

/** Send a control message, or say why it couldn't be sent. */
function sendMessage(message: Message): boolean {
  const sent = client.send(message);
  if (!sent) showNotice("Not connected to the server. Try again when it reconnects.");
  return sent;
}

function updateLogin(event: LoginEvent): void {
  const step = nextLogin(login, event);
  login = step.state;
  // If we're not connected the send fails quietly; "connected" sends it again.
  if (step.send) client.send(step.send);
  if (!isLoggedIn(login)) explainUrl = undefined;
}

// ---------------------------------------------------------------------------
// Drawing the page.

function render(): void {
  page.server.textContent = serverConnected
    ? "Server connected"
    : "Server not reachable, retrying…";
  page.loginState.textContent = loginLabel(login);

  renderStatus();
  renderControls();
  renderCorners();
  renderLogin();
}

function renderStatus(): void {
  page.status.replaceChildren(
    ...statusRows(view).map((row) => {
      const tr = document.createElement("tr");
      const label = document.createElement("td");
      const value = document.createElement("td");
      label.textContent = row.label;
      value.textContent = row.value; // textContent, never innerHTML: values come from the network
      value.className = row.state;
      tr.append(label, value);
      return tr;
    }),
  );
}

function renderControls(): void {
  const controls = controlStates(serverConnected, view);

  page.gameReason.textContent = controls.game.reason;
  renderChoices(page.modes, page.modesEmpty, modeChoices(view.game.status), controls.game, (id) =>
    sendMessage(send.setMode(id)),
  );
  page.resetMode.disabled = !controls.game.enabled;
  const explainOn = view.game.status?.explain_view === true;
  page.explainToggle.disabled = !controls.game.enabled;
  page.explainToggle.textContent = explainOn ? "Turn how-it-works off" : "Turn how-it-works on";

  page.visionReason.textContent = controls.vision.reason;
  renderChoices(
    page.detectors,
    page.detectorsEmpty,
    detectorChoices(view.vision.status),
    controls.vision,
    (id) => sendMessage(send.setDetector(id)),
  );
  page.relearn.disabled = !controls.vision.enabled;
  page.findCorners.disabled = !controls.vision.enabled;
  page.acceptCorners.disabled = !controls.acceptCorners.enabled;
}

/**
 * A button for each mode or detector. The buttons are only rebuilt when
 * something about them changes, so a button never disappears under a finger
 * because a status update arrived.
 */
function renderChoices(
  container: HTMLElement,
  empty: HTMLElement,
  choices: Choice[],
  control: Control,
  choose: (id: string) => void,
): void {
  empty.hidden = choices.length > 0;
  const key = JSON.stringify([choices, control.enabled]);
  if (container.dataset.key === key) return;
  container.dataset.key = key;

  container.replaceChildren(
    ...choices.map((choice) => {
      const button = document.createElement("button");
      button.type = "button";
      button.disabled = !control.enabled;
      button.textContent = choice.current ? `${choice.label} (now)` : choice.label;
      if (choice.current) button.className = "current";
      if (choice.detail) {
        const detail = document.createElement("small");
        detail.textContent = choice.detail;
        button.append(detail);
      }
      button.addEventListener("click", () => choose(choice.id));
      return button;
    }),
  );
}

/** Colours for the flags on tape vision saw, by how sure it was. */
const FLAG_COLOURS: Record<TapeMark["kind"], string> = {
  corner: "#5fd38a",
  unclear: "#ffb347",
  small: "#ff6b6b",
};

/** The corners found, or, if some are missing, a flag on each patch of tape seen. */
function renderCorners(): void {
  page.cornersResult.hidden = !pendingCorners && tapeMarks.length === 0;
  if (page.cornersResult.hidden) return;
  page.cornersButtons.hidden = !pendingCorners; // nothing to accept if some are missing
  // The mask shows no tape, so only a camera picture helps staff find it.
  const showsCamera = settings?.live_image === "raw" || settings?.live_image === "blurred";
  page.cornersPictureHint.hidden = !!explainUrl && showsCamera;

  // Behind the corners: the latest how-it-works picture if logged in and one
  // has arrived, otherwise a plain rectangle standing in for the camera frame.
  const frame = explainUrl ? explainFrameSize : DEFAULT_FRAME;
  const { width, height } = previewSize(frame);
  const svg = page.cornersSvg;
  svg.setAttribute("viewBox", `0 0 ${width} ${height}`);

  const parts: SVGElement[] = [];
  if (explainUrl) {
    parts.push(svgElement("image", { href: explainUrl, width, height }));
  } else {
    parts.push(svgElement("rect", { width, height, fill: "#333" }));
  }
  if (pendingCorners) {
    const preview = cornerPreview(pendingCorners, frame);
    parts.push(
      svgElement("polygon", {
        points: preview.polygon,
        fill: "rgba(77, 163, 255, 0.25)",
        stroke: "#4da3ff",
        "stroke-width": 2,
      }),
    );
    for (const point of preview.points) {
      parts.push(svgElement("circle", { cx: point.x, cy: point.y, r: 5, fill: "#ffb347" }));
    }
  }
  for (const flag of markFlags(tapeMarks, frame)) parts.push(...flagShapes(flag, width, height));
  svg.replaceChildren(...parts);

  const lines =
    tapeMarks.length > 0 ? describeMarks(tapeMarks) : describeCorners(pendingCorners ?? []);
  page.cornersList.replaceChildren(
    ...lines.map((text) => {
      const li = document.createElement("li");
      li.textContent = text;
      return li;
    }),
  );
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
  const element = document.createElementNS("http://www.w3.org/2000/svg", tag);
  for (const [name, value] of Object.entries(attributes)) element.setAttribute(name, String(value));
  return element;
}

function renderLogin(): void {
  const loggedIn = isLoggedIn(login);
  page.loginForm.hidden = login.kind !== "logged-out";
  page.loginMessage.textContent = login.kind === "logged-out" ? (login.message ?? "") : "";
  page.logout.hidden = login.kind === "logged-out";

  page.settingsSection.hidden = !loggedIn;
  page.explainSection.hidden = !loggedIn;
  page.explainImage.hidden = !explainUrl;
  page.explainEmpty.hidden = !!explainUrl;
  if (explainUrl) page.explainImage.src = explainUrl;
  else page.explainImage.removeAttribute("src");
}

function showNotice(text: string): void {
  page.notice.textContent = `${text} (Tap to hide.)`;
  page.notice.hidden = false;
}

// ---------------------------------------------------------------------------
// Settings form.

const FIELDS: FieldName[] = [
  "live_image",
  "attract_after_seconds",
  "floor_width",
  "floor_height",
  "floor_rotation",
  "tape_color",
  "explain_rate",
  "track_point",
  "threshold",
  "min_area",
];

function field(name: FieldName): HTMLInputElement | HTMLSelectElement {
  return $<HTMLInputElement>(name);
}

function fillSettingsForm(current: ExhibitSettings): void {
  const form = toForm(current);
  for (const name of FIELDS) field(name).value = form[name];
  showFieldErrors({});
}

function readSettingsForm(): SettingsForm {
  const form = {} as SettingsForm;
  for (const name of FIELDS) form[name] = field(name).value;
  return form;
}

function showFieldErrors(errors: Partial<Record<FieldName, string>>): void {
  for (const name of FIELDS) {
    const error = page.settingsForm.querySelector<HTMLElement>(`[data-error-for="${name}"]`);
    if (error) error.textContent = errors[name] ?? "";
  }
}

page.settingsForm.addEventListener("input", () => {
  settingsEdited = true;
  page.settingsMessage.textContent = "";
});

page.settingsForm.addEventListener("submit", (event) => {
  event.preventDefault();
  if (!settings) {
    page.settingsMessage.textContent = "Waiting for the current settings from the server.";
    return;
  }
  const result = readForm(readSettingsForm());
  if (!result.ok) {
    showFieldErrors(result.errors);
    page.settingsMessage.textContent = "Some settings need fixing (see above).";
    return;
  }
  showFieldErrors({});
  const change = changedSettings(settings, result.settings);
  if (Object.keys(change).length === 0) {
    page.settingsMessage.textContent = "Nothing has changed.";
    settingsEdited = false;
    return;
  }
  if (sendMessage(send.updateSettings(change))) {
    // The server sends the new settings to everyone, which refills the form.
    settingsEdited = false;
    page.settingsMessage.textContent = "Saved.";
  }
});

// ---------------------------------------------------------------------------
// Buttons.

page.resetMode.addEventListener("click", () => {
  if (confirm("Restart the current mode? A game in progress starts again.")) {
    sendMessage(send.resetMode());
  }
});

page.explainToggle.addEventListener("click", () => {
  const explainOn = view.game.status?.explain_view === true;
  sendMessage(send.setExplainView(!explainOn));
});

page.relearn.addEventListener("click", () => {
  if (confirm("Is the floor empty? Anyone standing on it becomes part of the floor.")) {
    sendMessage(send.relearnBackground());
  }
});

page.findCorners.addEventListener("click", () => {
  if (!sendMessage(send.requestCorners())) return;
  pendingCorners = undefined;
  tapeMarks = [];
  page.cornersMessage.textContent = "Looking for the corners…";
  clearTimeout(cornersTimer);
  cornersTimer = setTimeout(() => {
    page.cornersMessage.textContent = "Vision didn't answer. Try again.";
  }, CORNERS_TIMEOUT_MS);
  render();
});

page.acceptCorners.addEventListener("click", () => {
  if (!pendingCorners) return;
  if (sendMessage(send.setCalibration(pendingCorners))) {
    pendingCorners = undefined;
    tapeMarks = [];
    page.cornersMessage.textContent = "Calibration saved. Check the game status above.";
    render();
  }
});

page.rejectCorners.addEventListener("click", () => {
  pendingCorners = undefined;
  tapeMarks = [];
  page.cornersMessage.textContent = "Corners rejected. The old calibration stays.";
  render();
});

page.loginForm.addEventListener("submit", (event) => {
  event.preventDefault();
  updateLogin({ type: "submit", password: page.password.value });
  page.password.value = ""; // the password lives only in the login state, in memory
  render();
});

page.logout.addEventListener("click", () => {
  updateLogin({ type: "logout" });
  // The server forgets a login when the connection closes, so reconnect.
  // That also stops camera images arriving.
  client.close();
  serverConnected = false;
  view = NOTHING_CONNECTED;
  client = start();
  // Forget unsaved edits; the form refills from the server's settings.
  settingsEdited = false;
  if (settings) fillSettingsForm(settings);
  page.settingsMessage.textContent = "";
  render();
});

page.notice.addEventListener("click", () => {
  page.notice.hidden = true;
});

render();
