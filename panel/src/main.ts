/**
 * The operator panel page (SPEC.md 7.4), with two views in one page: Today
 * for any staff member, and Setup for whoever installs the exhibit. This file
 * only connects the page to the server and to the DOM; the decisions live in
 * the other files, which have tests.
 *
 * Every click is answered at once: the button says it's waiting, then the
 * exhibit's own status shows it happened (`requests.ts`). Settings save as
 * soon as they're changed, each with its own "Saved".
 *
 * Security: everything from the network is shown with textContent or as an
 * attribute value, never with innerHTML.
 *
 * The whole panel is behind the staff password (P-6). The server sends this
 * page nothing before login, and until then the page shows only the login.
 */
import { browserServerUrl, connect, type Client } from "@blsc/client";
import type { Corners, ExhibitSettings, Message, TapeMark } from "@blsc/contract";
import { advice } from "./advice.ts";
import {
  controlStates,
  detectorChoices,
  modeChoices,
  type Choice,
  type Control,
} from "./controls.ts";
import { DEFAULT_FRAME, describeCorners, describeMarks, explainImageUrl } from "./corners.ts";
import { confirmOnButton, toast } from "./feedback.ts";
import {
  isLoggedIn,
  LOGGED_OUT,
  loginLabel,
  mayShowPanel,
  nextLogin,
  type LoginEvent,
} from "./login.ts";
import * as send from "./messages.ts";
import { drawMarks, drawPicture } from "./picture.ts";
import {
  isDone,
  nothingToDo,
  REQUEST_TIMEOUT_MS,
  timeoutMessage,
  type Request,
} from "./requests.ts";
import {
  cameraChoices,
  changeField,
  FIELDS,
  FLOOR_ROTATION_CHOICES,
  LIVE_IMAGE_CHOICES,
  lockChoices,
  MARKER_CHECK_MODE,
  ON_OFF_CHOICES,
  SOUND_CHOICES,
  toForm,
  TRACK_POINT_CHOICES,
  type FieldName,
} from "./settings.ts";
import {
  cameraState,
  healthRows,
  NOTHING_CONNECTED,
  overview,
  problems,
  statusRows,
  type Overview,
  type Row,
} from "./status.ts";
import { afterConnectionChange, CLOSED, nowShowing, shellActions, type Closing } from "./today.ts";
import { viewFromHash } from "./views.ts";

/** How long to wait for vision to answer "find corners". */
const CORNERS_TIMEOUT_MS = 10_000;
/** How long to wait for the server to confirm a setting. */
const SAVE_TIMEOUT_MS = 4000;
/** How long the exhibit gets to close before we say it didn't. */
const CLOSE_TIMEOUT_MS = 10_000;
/** How long "Saved" stays beside a setting. */
const SAVED_NOTE_MS = 2500;

// ---------------------------------------------------------------------------
// What the page knows. Everything shown is drawn from these.

/** Connected, and logged in: until then the server tells us nothing. */
let ready = false;
let serverConnected = false;
let view: Overview = NOTHING_CONNECTED;
let closing: Closing = "no";
let closingTimer: ReturnType<typeof setTimeout> | undefined;
let login = LOGGED_OUT;
/** The settings the server last confirmed. */
let confirmed: ExhibitSettings | undefined;
/** The same, with changes still on their way to the server. */
let settings: ExhibitSettings | undefined;
/** Settings sent and not confirmed yet, each with the timer that gives up on it. */
const saving = new Map<FieldName, ReturnType<typeof setTimeout>>();
/** The setting being typed in, so an update from the server doesn't overwrite it. */
let editing: FieldName | undefined;
/** What staff asked for and are waiting to see, at most one of each kind. */
const requests = new Map<Request["kind"], Request>();
const requestTimers = new Map<Request["kind"], ReturnType<typeof setTimeout>>();
/** Corners vision found, waiting for staff to accept or reject them. */
let pendingCorners: Corners | undefined;
/** The tape vision saw, if it couldn't find all four corners or had to guess. */
let tapeMarks: TapeMark[] = [];
/** Set while vision is looking for corners. */
let cornersTimer: ReturnType<typeof setTimeout> | undefined;
/** Whether this panel shows the camera pictures itself (P-14). Not the wall: that's the game's. */
let previewing = false;
/** The latest camera picture, as a data URL. Only kept while previewing. */
let explainUrl: string | undefined;
let explainFrameSize = DEFAULT_FRAME;

// ---------------------------------------------------------------------------
// Page elements.

const $ = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T;

const page = {
  health: $("health"),
  problems: $("problems"),
  status: $("status"),
  viewToday: $("view-today"),
  viewSetup: $("view-setup"),
  tabToday: $("tab-today"),
  tabSetup: $("tab-setup"),
  nowHeadline: $("now-headline"),
  nowNotes: $("now-notes"),
  advice: $("advice"),
  adviceNone: $("advice-none"),
  actionsHint: $("actions-hint"),
  locked: $("locked"),
  lockedReason: $("locked-reason"),
  volumeNow: $("volume-now"),
  explainSetup: $<HTMLButtonElement>("explain-setup"),
  cameraState: $("camera-state"),
  preview: $<HTMLButtonElement>("preview"),
  startCheck: $<HTMLButtonElement>("start-check"),
  stopCheck: $<HTMLButtonElement>("stop-check"),
  gameReason: $("game-reason"),
  modes: $("modes"),
  modesEmpty: $("modes-empty"),
  resetMode: $<HTMLButtonElement>("reset-mode"),
  endGame: $<HTMLButtonElement>("end-game"),
  goToLobby: $<HTMLButtonElement>("go-to-lobby"),
  closeExhibit: $<HTMLButtonElement>("close-exhibit"),
  explainToggle: $<HTMLButtonElement>("explain-toggle"),
  visionReason: $("vision-reason"),
  detectors: $("detectors"),
  detectorsEmpty: $("detectors-empty"),
  relearn: $<HTMLButtonElement>("relearn"),
  findCorners: $<HTMLButtonElement>("find-corners"),
  cornersMessage: $("corners-message"),
  cornersList: $("corners-list"),
  cornersButtons: $("corners-buttons"),
  acceptCorners: $<HTMLButtonElement>("accept-corners"),
  rejectCorners: $<HTMLButtonElement>("reject-corners"),
  loginForm: $<HTMLFormElement>("login-form"),
  password: $<HTMLInputElement>("password"),
  loginMessage: $("login-message"),
  logIn: $<HTMLButtonElement>("log-in"),
  loginState: $("login-state"),
  logout: $<HTMLButtonElement>("logout"),
};

/** Fill a settings dropdown with its choices. */
function fillSelect(
  name: FieldName,
  choices: readonly { value: string | number; label: string }[],
): void {
  for (const { value, label } of choices) field(name).append(new Option(label, String(value)));
}
fillSelect("live_image", LIVE_IMAGE_CHOICES);
fillSelect("floor_rotation", FLOOR_ROTATION_CHOICES);
fillSelect("track_point", TRACK_POINT_CHOICES);
fillSelect("tutorial", ON_OFF_CHOICES);
fillSelect("floor_choices", ON_OFF_CHOICES);
fillSelect("sound", SOUND_CHOICES);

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
      clearTimeout(closingTimer);
      closing = afterConnectionChange(closing, connected);
      if (!connected) forgetExhibit();
      updateLogin({ type: connected ? "connected" : "disconnected" });
      render();
    },
    onMessage: (message) => {
      if (isCurrent()) receive(message);
    },
  });
  return started;
}

/** The connection dropped: nothing we knew or were waiting for can be trusted. */
function forgetExhibit(): void {
  view = NOTHING_CONNECTED;
  for (const kind of [...requests.keys()]) endRequest(kind);
  stopLookingForCorners();
  for (const name of [...saving.keys()]) saveFailed(name, "Not saved: the connection dropped.");
}

function receive(message: Message): void {
  switch (message.type) {
    case "connections":
      view = overview(message);
      for (const [kind, request] of requests) if (isDone(request, view)) endRequest(kind);
      break;
    case "auth_result":
      updateLogin({ type: "auth_result", ok: message.ok, message: message.message });
      // The server forgets a preview when the connection drops.
      if (previewing && isLoggedIn(login)) client.send(send.setPreview(true));
      break;
    case "settings":
      confirmed = message.settings;
      settings = message.settings;
      for (const name of [...saving.keys()]) saveConfirmed(name);
      fillSettings();
      break;
    case "corners_result":
      stopLookingForCorners();
      pendingCorners = message.corners ?? undefined;
      tapeMarks = message.marks ?? [];
      page.cornersMessage.textContent = message.corners
        ? (message.message ?? "Check the corners sit on the tape, then accept or reject.")
        : `No corners found: ${message.message ?? "no reason given"}`;
      break;
    case "preview_frame":
      // The server only sends these after login. Check anyway (P-6). One may
      // also arrive just after the preview was stopped.
      if (!isLoggedIn(login) || !previewing) return;
      explainUrl = explainImageUrl(message);
      explainFrameSize = message.frame;
      renderPicture(); // several a second, so only the picture is redrawn
      return;
    case "error":
      if (message.rejected_type === "update_settings") {
        for (const name of [...saving.keys()]) saveFailed(name, `Not saved: ${message.message}`);
      } else {
        if (message.rejected_type === "close_exhibit") stopClosing();
        toast(`The server said: ${message.message}`, "problem");
      }
      break;
    default:
      return; // Other messages are for other components.
  }
  render();
}

/** Send a control message, or say why it couldn't be sent. */
function sendMessage(message: Message): boolean {
  const sent = client.send(message);
  if (!sent) toast("Not connected to the server. Try again when it reconnects.", "problem");
  return sent;
}

/** Ask for something and show it as waiting until the exhibit's status shows it. */
function ask(request: Request, message: Message): void {
  if (nothingToDo(request, view) && !requests.has(request.kind)) return;
  if (!sendMessage(message)) return;
  endRequest(request.kind);
  requests.set(request.kind, request);
  requestTimers.set(
    request.kind,
    setTimeout(() => {
      endRequest(request.kind);
      toast(timeoutMessage(request), "problem");
      render();
    }, REQUEST_TIMEOUT_MS),
  );
  render();
}

function endRequest(kind: Request["kind"]): void {
  clearTimeout(requestTimers.get(kind));
  requestTimers.delete(kind);
  requests.delete(kind);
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
  ready = serverConnected && isLoggedIn(login);
  renderStatus();
  renderToday();
  renderControls();
  renderCorners();
  renderPicture();
  renderLogin();
}

function renderStatus(): void {
  page.health.replaceChildren(
    ...healthRows(ready, view).map((row) =>
      textElement("li", `${row.label}: ${row.value}`, row.state),
    ),
  );
  // Only redrawn when they change, so screen readers don't repeat them.
  const found = closing === "closed" ? [] : problems(ready, view);
  if (page.problems.dataset.key !== JSON.stringify(found)) {
    page.problems.dataset.key = JSON.stringify(found);
    page.problems.replaceChildren(...found.map((text) => textElement("li", text)));
  }
  page.status.replaceChildren(...statusRows(view).map(statusRow));
}

function renderToday(): void {
  const now = closing === "closed" ? CLOSED : nowShowing(ready, view, settings);
  setText(page.nowHeadline, now.headline); // only when changed: it's read aloud
  page.nowNotes.replaceChildren(...now.notes.map((text) => textElement("li", text)));

  const found = closing === "closed" ? [] : advice(ready, view);
  page.adviceNone.hidden = found.length > 0 || closing === "closed";
  page.advice.replaceChildren(
    ...found.map(({ problem, action }) => {
      const item = textElement("li", "");
      item.append(textElement("strong", problem), textElement("p", action));
      return item;
    }),
  );
}

function setText(element: HTMLElement, text: string): void {
  if (element.textContent !== text) element.textContent = text;
}

function statusRow(row: Row): HTMLElement {
  const tr = document.createElement("tr");
  tr.append(textElement("td", row.label), textElement("td", row.value, row.state));
  return tr;
}

/** An element holding plain text: textContent, never innerHTML, as it may come from the network. */
function textElement(tag: string, text: string, className = ""): HTMLElement {
  const made = document.createElement(tag);
  made.textContent = text;
  made.className = className;
  return made;
}

function renderControls(): void {
  const controls = controlStates(ready, view);

  page.gameReason.textContent = controls.game.reason;
  const mode = requests.get("mode");
  const waitingFor = mode?.kind === "mode" ? mode.id : undefined;
  const modes = modeChoices(view.game.status);
  renderChoices(
    page.modes,
    page.modesEmpty,
    modes.filter((choice) => choice.id !== MARKER_CHECK_MODE),
    controls.game,
    waitingFor,
    startGame,
  );

  const actions = shellActions(ready, view, settings?.locked_mode ?? null);
  page.resetMode.disabled = !actions.restart;
  page.endGame.disabled = !actions.end;
  page.endGame.classList.toggle("waiting", requests.has("end"));
  page.goToLobby.disabled = !actions.lobby;
  page.goToLobby.classList.toggle("waiting", requests.has("lobby"));
  page.actionsHint.textContent = actions.hint;
  page.closeExhibit.disabled = !ready || closing !== "no";
  page.closeExhibit.classList.toggle("waiting", closing === "asked");
  // These dropdowns list what the game and vision report, so they change.
  const lockedMode = settings?.locked_mode ?? null;
  renderSettingChoices("locked_mode", lockChoices(view.game.status?.modes ?? [], lockedMode));
  const cameras = view.vision.status?.cameras ?? [];
  renderSettingChoices("camera", cameraChoices(cameras, settings?.camera ?? null));

  const check = modes.find((choice) => choice.id === MARKER_CHECK_MODE);
  const checking = check?.current === true;
  const startingCheck = waitingFor === MARKER_CHECK_MODE;
  page.startCheck.disabled = !controls.game.enabled || !check;
  page.startCheck.classList.toggle("waiting", startingCheck);
  page.startCheck.classList.toggle("current", checking && !startingCheck);
  page.startCheck.textContent = startingCheck
    ? "Starting the check…"
    : checking
      ? "Dots are on the floor"
      : "Show dots on the floor";
  page.stopCheck.disabled = !actions.end || !checking;

  const explain = requests.get("explain");
  const explainOn = view.game.status?.explain_view === true;
  for (const button of [page.explainToggle, page.explainSetup]) {
    button.disabled = !controls.game.enabled;
    button.classList.toggle("waiting", explain !== undefined);
    button.classList.toggle("current", explainOn && !explain);
    button.textContent =
      explain?.kind === "explain"
        ? `${explain.on ? "Showing" : "Hiding"} the camera view…`
        : explainOn
          ? "Hide the camera view"
          : "Show the camera view on the wall";
  }

  // Turning it off always works, even without vision.
  page.preview.disabled = !controls.vision.enabled && !previewing;
  page.preview.classList.toggle("current", previewing);
  page.preview.setAttribute("aria-pressed", String(previewing));
  page.preview.textContent = previewing ? "Stop the preview" : "Preview the camera here";

  page.visionReason.textContent = controls.vision.reason;
  setText(page.cameraState, cameraState(ready, view));
  const detector = requests.get("detector");
  renderChoices(
    page.detectors,
    page.detectorsEmpty,
    detectorChoices(view.vision.status),
    controls.vision,
    detector?.kind === "detector" ? detector.id : undefined,
    (id) => ask({ kind: "detector", id }, send.setDetector(id)),
  );
  page.relearn.disabled = !controls.vision.enabled;
  page.findCorners.disabled = !controls.vision.enabled || cornersTimer !== undefined;
  page.findCorners.textContent = cornersTimer !== undefined ? "Looking…" : "Find corners";
  page.acceptCorners.disabled = !controls.acceptCorners.enabled;
}

/** Start a game once. With the camera lost, the game holds it until the camera is back. */
function startGame(id: string): void {
  ask({ kind: "mode", id }, send.setMode(id));
  if (requests.has("mode") && view.game.status?.shell_state === "camera_lost") {
    toast("It will start when the camera is back.");
  }
}

/**
 * A button for each game or detector. Buttons are made once and then updated
 * in place, so one never disappears under a finger or loses the keyboard.
 */
function renderChoices(
  container: HTMLElement,
  empty: HTMLElement,
  choices: Choice[],
  control: Control,
  waitingFor: string | undefined,
  choose: (id: string) => void,
): void {
  empty.hidden = choices.length > 0;
  const ids = JSON.stringify(choices.map((choice) => choice.id));
  if (container.dataset.ids !== ids) {
    container.dataset.ids = ids;
    container.replaceChildren(
      ...choices.map(({ id }) => {
        const button = document.createElement("button");
        button.type = "button";
        button.append(document.createElement("span"), document.createElement("small"));
        button.addEventListener("click", () => choose(id));
        return button;
      }),
    );
  }
  choices.forEach((choice, i) => {
    const button = container.children[i] as HTMLButtonElement;
    const waiting = choice.id === waitingFor;
    const current = choice.current && waitingFor === undefined;
    button.disabled = !control.enabled;
    button.classList.toggle("waiting", waiting);
    button.classList.toggle("current", current);
    button.setAttribute("aria-pressed", String(current));
    const suffix = waiting ? " – switching…" : current ? " (now)" : "";
    button.firstElementChild!.textContent = choice.label + suffix;
    button.lastElementChild!.textContent = choice.detail;
  });
}

/** Refill a settings dropdown, but only if its choices changed: it may be open. */
function renderSettingChoices(
  name: "locked_mode" | "camera",
  choices: readonly { value: string; label: string }[],
): void {
  const select = field(name);
  const key = JSON.stringify(choices);
  if (select.dataset.key === key) return;
  select.dataset.key = key;
  select.replaceChildren();
  fillSelect(name, choices);
  if (settings) select.value = toForm(settings)[name];
}

/** Show Today or Setup, whichever the address says. */
function renderView(): void {
  const shown = mayShowPanel(login) ? viewFromHash(window.location.hash) : undefined;
  page.viewToday.hidden = shown !== "today";
  page.viewSetup.hidden = shown !== "setup";
  page.tabToday.toggleAttribute("aria-current", shown === "today");
  page.tabSetup.toggleAttribute("aria-current", shown === "setup");
}
window.addEventListener("hashchange", () => {
  // The picture is only in Setup, so don't keep it coming while it can't be seen.
  if (viewFromHash(window.location.hash) !== "setup") setPreviewing(false);
  render();
});

function setPreviewing(on: boolean): void {
  if (on === previewing) return;
  if (on) {
    if (!sendMessage(send.setPreview(true))) return;
  } else {
    client.send(send.setPreview(false)); // if this can't be sent, the lost connection stopped it
  }
  previewing = on;
  explainUrl = undefined;
}

function renderCorners(): void {
  page.cornersButtons.hidden = !pendingCorners; // nothing to accept if some are missing
  drawMarks(pendingCorners, tapeMarks, explainUrl ? explainFrameSize : DEFAULT_FRAME);

  // With flags on the picture, the list explains them. Otherwise it lists the corners.
  const lines =
    pendingCorners && tapeMarks.length === 0
      ? describeCorners(pendingCorners)
      : describeMarks(tapeMarks);
  page.cornersList.replaceChildren(...lines.map((text) => textElement("li", text)));
}

function renderPicture(): void {
  const marked = pendingCorners !== undefined || tapeMarks.length > 0;
  const empty = marked
    ? "" // the corners are drawn there instead
    : previewing
      ? "Waiting for a picture…"
      : "Preview the camera to see the picture";
  drawPicture(explainUrl, explainUrl ? explainFrameSize : DEFAULT_FRAME, empty);
}

function renderLogin(): void {
  const shown = mayShowPanel(login);
  document.body.classList.toggle("logged-in", shown);
  page.locked.hidden = shown;
  setText(
    page.lockedReason,
    serverConnected
      ? "Use the staff password to open the control panel."
      : "Can't reach the arcade. Check it has been started on its computer, and that this device is on the staff network.",
  );
  renderView();
  // Typing can start before the connection is up, but there is nobody to ask yet.
  page.logIn.disabled = !serverConnected || login.kind === "waiting";
  page.logIn.textContent = login.kind === "waiting" ? "Logging in…" : "Log in";
  page.loginState.textContent = loginLabel(login);
  page.loginMessage.textContent = login.kind === "logged-out" ? (login.message ?? "") : "";
}

// ---------------------------------------------------------------------------
// Settings. Each one is sent as soon as it's changed.

function field(name: FieldName): HTMLInputElement | HTMLSelectElement {
  return $<HTMLInputElement>(name);
}

function note(name: FieldName, text: string, kind: "" | "ok" | "problem" = ""): void {
  const element = document.querySelector<HTMLElement>(`[data-note-for="${name}"]`)!;
  element.textContent = text;
  element.className = `note ${kind}`;
}

/** Show the server's settings, except in a field someone is typing in. */
function fillSettings(): void {
  if (!settings) return;
  const form = toForm(settings);
  for (const name of FIELDS) if (name !== editing) field(name).value = form[name];
  showVolume();
}

/** The slider has no number of its own. */
function showVolume(): void {
  setText(page.volumeNow, `${field("volume").value}%`);
}

function saveField(name: FieldName): void {
  editing = undefined;
  if (!settings) return;
  const result = changeField(settings, name, field(name).value);
  if (!result.ok) {
    note(name, result.error, "problem");
    editing = name; // keep what was typed, so it can be corrected
    return;
  }
  if (Object.keys(result.change).length === 0) {
    note(name, "");
    fillSettings();
    return;
  }
  if (!client.send(send.updateSettings(result.change))) {
    saveFailed(name, "Not saved: not connected to the server.");
    return;
  }
  // Build on this change straight away: the next one may come before the
  // server answers, and width and height are sent together.
  settings = { ...settings, ...result.change };
  note(name, "Saving…");
  clearTimeout(saving.get(name));
  saving.set(
    name,
    setTimeout(() => saveFailed(name, "Not saved: the server didn't answer."), SAVE_TIMEOUT_MS),
  );
}

function saveConfirmed(name: FieldName): void {
  clearTimeout(saving.get(name));
  saving.delete(name);
  note(name, "Saved ✓", "ok");
  setTimeout(() => {
    if (document.querySelector(`[data-note-for="${name}"].ok`)) note(name, "");
  }, SAVED_NOTE_MS);
}

/** Say so, and go back to what the server has. */
function saveFailed(name: FieldName, why: string): void {
  clearTimeout(saving.get(name));
  saving.delete(name);
  note(name, why, "problem");
  settings = confirmed;
  fillSettings();
}

for (const name of FIELDS) {
  field(name).addEventListener("input", () => {
    editing = name;
    note(name, "");
  });
  // "change" comes when staff pick, press Enter or leave the field.
  // A slider's comes when it's let go.
  field(name).addEventListener("change", () => saveField(name));
}
field("volume").addEventListener("input", showVolume);

// ---------------------------------------------------------------------------
// Buttons.

confirmOnButton(page.resetMode, "Click again to restart the game", () => {
  if (sendMessage(send.resetMode())) toast("Restart sent to the game.");
});

confirmOnButton(page.endGame, "Click again to end the game", () => {
  ask({ kind: "end" }, send.endGame());
});

confirmOnButton(page.goToLobby, "Click again to go to the lobby", () => {
  ask({ kind: "lobby" }, send.goToLobby());
});

confirmOnButton(page.closeExhibit, "Click again to close everything", () => {
  if (!sendMessage(send.closeExhibit())) return;
  closing = "asked";
  closingTimer = setTimeout(() => {
    stopClosing();
    toast("It didn't close. Use the Start menu on the exhibit's computer.", "problem");
    render();
  }, CLOSE_TIMEOUT_MS);
  render();
});

function stopClosing(): void {
  clearTimeout(closingTimer);
  closing = "no";
}

confirmOnButton(page.relearn, "Is the floor empty? Click again", () => {
  if (sendMessage(send.relearnBackground())) {
    toast("Re-learning the empty floor. Keep it clear for a few seconds.");
  }
});

for (const button of [page.explainToggle, page.explainSetup]) {
  button.addEventListener("click", () => {
    // A second click while waiting means "no, the other way".
    const waiting = requests.get("explain");
    const now = waiting?.kind === "explain" ? waiting.on : view.game.status?.explain_view === true;
    ask({ kind: "explain", on: !now }, send.setExplainView(!now));
  });
}

page.preview.addEventListener("click", () => {
  setPreviewing(!previewing);
  render();
});

page.startCheck.addEventListener("click", () => startGame(MARKER_CHECK_MODE));
page.stopCheck.addEventListener("click", () => ask({ kind: "end" }, send.endGame()));

function stopLookingForCorners(): void {
  clearTimeout(cornersTimer);
  cornersTimer = undefined;
}

function clearCorners(text: string): void {
  pendingCorners = undefined;
  tapeMarks = [];
  page.cornersMessage.textContent = text;
}

page.findCorners.addEventListener("click", () => {
  if (!sendMessage(send.requestCorners())) return;
  clearCorners("Looking for the corners…");
  cornersTimer = setTimeout(() => {
    cornersTimer = undefined;
    page.cornersMessage.textContent = "Vision didn't answer. Try again.";
    render();
  }, CORNERS_TIMEOUT_MS);
  render();
});

page.acceptCorners.addEventListener("click", () => {
  if (!pendingCorners || !sendMessage(send.setCalibration(pendingCorners))) return;
  clearCorners("Corners sent. If the game can't use them, it says so at the top.");
  render();
});

page.rejectCorners.addEventListener("click", () => {
  clearCorners("Corners rejected. The old calibration stays.");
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
  previewing = false;
  // The server forgets a login when the connection closes, so reconnect.
  // That also stops camera images arriving.
  client.close();
  serverConnected = false;
  forgetExhibit();
  editing = undefined; // forget unsaved typing
  fillSettings();
  client = start();
  render();
});

render();
