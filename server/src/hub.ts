/**
 * The message hub (SPEC.md S-2, S-4). Keeps track of connected clients,
 * relays messages according to ROUTES, checks the panel password (P-6),
 * decides who may have camera images, stores settings (S-3) and tells operator
 * panels who is connected.
 *
 * The hub works with a tiny `Connection` interface instead of real sockets,
 * so it can be tested without a network.
 */
import { createHash, timingSafeEqual } from "node:crypto";
import {
  createMessage,
  parseMessage,
  type Message,
  type MessageOf,
  type MessageType,
  type Status,
} from "@blsc/contract";
import { ROUTES } from "./routes.ts";
import type { ConfigStore } from "./store.ts";

export interface Connection {
  send(text: string): void;
}

export interface HubOptions {
  /**
   * The staff password for the operator panel (SPEC.md P-6). If unset, no
   * panel can log in, so the whole panel stays locked.
   */
  password?: string;
  /**
   * Close the whole exhibit (SPEC.md P-12). Unset when nothing can: the server
   * was started by hand, not by the supervisor.
   */
  closeExhibit?: () => void;
  now?: () => number;
  log?: (text: string) => void;
}

type Component = Status["component"];

interface ClientInfo {
  /** Unknown until the client sends `hello`. */
  component?: Component;
  name?: string;
  lastSeen: number;
  status?: Status;
  /** A panel that has given the right password (SPEC.md P-6). */
  loggedIn: boolean;
  /** A panel that is showing the camera pictures itself (SPEC.md P-14). */
  previewing: boolean;
  /** Connected from the exhibit computer itself (see local.ts). */
  onThisComputer: boolean;
}

/**
 * The game page sends a status every second. If nothing has arrived for this
 * long, it counts as gone, even if its connection is still open.
 */
export const GAME_SILENT_AFTER_SECONDS = 10;

export class Hub {
  private readonly clients = new Map<Connection, ClientInfo>();
  private readonly store: ConfigStore;
  private readonly password: string | undefined;
  private readonly closeExhibit: (() => void) | undefined;
  private readonly now: () => number;
  private readonly log: (text: string) => void;
  /** Whether staff have the camera view on. Not stored: off after a restart is the safe answer. */
  private explainView = false;
  /** Whether vision was last told to send pictures. */
  private picturesOn = false;
  /** Whether vision was last told that a panel is previewing. */
  private previewOn = false;

  constructor(store: ConfigStore, options: HubOptions = {}) {
    this.store = store;
    this.password = options.password || undefined;
    this.closeExhibit = options.closeExhibit;
    this.now = options.now ?? (() => Date.now() / 1000);
    this.log = options.log ?? console.log;
  }

  addClient(connection: Connection, { onThisComputer = false } = {}): void {
    this.clients.set(connection, {
      lastSeen: this.now(),
      loggedIn: false,
      previewing: false,
      onThisComputer,
    });
  }

  /**
   * Whether the game page on this computer is connected and talking. The
   * supervisor asks, to restart a browser whose page has crashed (SPEC.md R-2).
   */
  hasLocalGame(): boolean {
    const since = this.now() - GAME_SILENT_AFTER_SECONDS;
    return [...this.clients.values()].some(
      (info) => info.component === "game" && info.onThisComputer && info.lastSeen > since,
    );
  }

  removeClient(connection: Connection): void {
    const info = this.clients.get(connection);
    this.clients.delete(connection);
    this.updatePictures();
    if (info?.component) {
      this.log(`${label(info)} disconnected`);
      this.broadcastConnections();
    }
  }

  /** Handle one incoming text message from a client. Never throws. */
  receive(connection: Connection, text: string): void {
    const info = this.clients.get(connection);
    if (!info) return;
    info.lastSeen = this.now();

    const result = parseMessage(text);
    if (!result.ok) {
      this.log(`Dropped message from ${label(info)}: ${result.error}`);
      this.reply(connection, "error", { message: result.error });
      return;
    }
    const message = result.message;

    if (ROUTES[message.type].staffOnly && !info.loggedIn) {
      this.log(`Refused ${message.type} from ${label(info)}: not logged in`);
      this.reply(connection, "error", {
        message: "Log in on the operator panel first.",
        rejected_type: message.type,
      });
      return;
    }
    if (ROUTES[message.type].handledByServer) this.handle(connection, info, message);
    if (LOGGED_COMMANDS.has(message.type)) {
      const { v: _v, type, ...fields } = message;
      this.log(`${label(info)} sent ${type} ${JSON.stringify(fields)}`);
    }
    this.relay(message, connection);
  }

  /**
   * Log when a component starts or stops working, and mode or detector
   * changes. The game runs in a browser with no log file of its own, so this
   * is where its problems are recorded (SPEC.md R-5).
   */
  private logStatusChange(info: ClientInfo, before: Status | undefined, after: Status): void {
    const who = label(info);
    if (before?.ok !== after.ok) {
      this.log(`${who} ${after.ok ? "is working" : "has a problem"}: ${after.message ?? "-"}`);
    }
    if (after.mode && after.mode !== before?.mode) this.log(`${who} mode is ${after.mode}`);
    if (after.detector && after.detector !== before?.detector) {
      this.log(`${who} detector is ${after.detector}`);
    }
  }

  /** Send the current connection list to every panel (SPEC.md S-4). */
  broadcastConnections(): void {
    const message = createMessage("connections", {
      t: this.now(),
      components: [...this.clients.values()]
        .filter((info) => info.component)
        .map((info) => ({
          component: info.component!,
          connected: true,
          last_seen: info.lastSeen,
          ...(info.name ? { name: info.name } : {}),
          ...(info.status ? { status: info.status } : {}),
        })),
    });
    this.sendTo(["panel"], message);
  }

  private handle(connection: Connection, info: ClientInfo, message: Message): void {
    switch (message.type) {
      case "hello":
        info.component = message.component;
        if (message.name) info.name = message.name;
        this.log(`${label(info)} connected`);
        this.onHello(connection, info);
        this.broadcastConnections();
        break;
      case "status": {
        this.logStatusChange(info, info.status, message);
        const changed = !sameStatus(info.status, message);
        info.status = message;
        this.updatePictures();
        // Tell panels about a change at once, so staff see what a click did.
        // Unchanged heartbeats wait for the regular update (server.ts).
        if (changed) this.broadcastConnections();
        break;
      }
      case "auth":
        this.logIn(connection, info, message.password);
        break;
      case "update_settings":
        this.save(connection, () => this.store.updateSettings(message.settings));
        this.log(`Settings changed by ${label(info)}: ${Object.keys(message.settings).join(", ")}`);
        this.sendTo(ALL_COMPONENTS, this.settingsMessage());
        break;
      case "set_calibration":
        this.save(connection, () => this.store.setCalibration(message.corners));
        this.log("Calibration changed");
        break;
      case "set_explain_view":
        this.explainView = message.enabled;
        this.updatePictures();
        break;
      case "set_preview":
        info.previewing = message.enabled;
        this.updatePictures();
        break;
      case "close_exhibit":
        this.close(connection);
        break;
    }
  }

  /**
   * Store a change. If the disk refuses, carry on with it and tell staff: one
   * unwritable file must not take the whole exhibit down.
   */
  private save(connection: Connection, change: () => void): void {
    try {
      change();
    } catch (error) {
      this.log(`Could not write the settings file: ${String(error)}`);
      this.reply(connection, "error", {
        message: "The change works now, but couldn't be written to disk. It's lost on a restart.",
      });
    }
  }

  /**
   * Vision makes explain frames only while something shows them: the camera
   * view, or a mode that needs them, such as how it works (SPEC.md C-4a). Only
   * a game page that may see camera pictures can ask for them. Because this
   * comes from its status, it ends by itself if the page goes away. So does a
   * panel's preview, which is a separate picture (P-14).
   */
  private updatePictures(): void {
    const preview = [...this.clients.values()].some((info) => info.loggedIn && info.previewing);
    if (preview !== this.previewOn) {
      this.previewOn = preview;
      this.sendTo(["vision"], createMessage("set_preview", { enabled: preview }));
    }
    const on =
      this.explainView ||
      [...this.clients.values()].some(
        (info) =>
          info.component === "game" &&
          info.onThisComputer &&
          info.status?.explain_frames_wanted === true,
      );
    if (on === this.picturesOn) return;
    this.picturesOn = on;
    this.sendTo(["vision"], createMessage("set_explain_view", { enabled: on }));
  }

  /** Ask the supervisor to stop everything (SPEC.md P-12). */
  private close(connection: Connection): void {
    if (!this.closeExhibit) {
      this.reply(connection, "error", {
        message:
          "This copy of the arcade wasn't started from its shortcut, so the panel can't close it. Close it where it was started.",
        rejected_type: "close_exhibit",
      });
      return;
    }
    this.closeExhibit();
  }

  /** Bring a newly connected component up to date. A panel has to log in first. */
  private onHello(connection: Connection, info: ClientInfo): void {
    if (info.component === "panel") return;
    connection.send(JSON.stringify(this.settingsMessage()));
    const { calibration } = this.store.get();
    if (info.component === "game" && calibration) {
      this.reply(connection, "set_calibration", { corners: calibration });
    }
    if (info.component === "game") {
      this.reply(connection, "set_explain_view", { enabled: this.explainView });
    }
    if (info.component === "vision") {
      this.reply(connection, "set_explain_view", { enabled: this.picturesOn });
      this.reply(connection, "set_preview", { enabled: this.previewOn });
    }
    if (info.component === "game" && !info.onThisComputer) {
      this.log(`${label(info)} is from another computer or website, so it gets no camera pictures`);
    }
  }

  /** Check the panel password (SPEC.md P-6). Never logs the password itself. */
  private logIn(connection: Connection, info: ClientInfo, password: string): void {
    if (info.component !== "panel") {
      this.reply(connection, "auth_result", {
        ok: false,
        message: "Only the operator panel logs in.",
      });
      return;
    }
    if (!this.password) {
      this.log(`${label(info)} tried to log in, but no panel password is set (PANEL_PASSWORD)`);
      this.reply(connection, "auth_result", {
        ok: false,
        message: "No panel password is set on the server. Set PANEL_PASSWORD and restart it.",
      });
      return;
    }
    info.loggedIn = samePassword(password, this.password);
    this.log(`${label(info)} ${info.loggedIn ? "logged in" : "gave a wrong password"}`);
    this.reply(
      connection,
      "auth_result",
      info.loggedIn ? { ok: true } : { ok: false, message: "Wrong password." },
    );
    if (info.loggedIn) {
      connection.send(JSON.stringify(this.settingsMessage()));
      this.broadcastConnections();
    }
  }

  private settingsMessage(): MessageOf<"settings"> {
    return createMessage("settings", { settings: this.store.settings() });
  }

  private reply<T extends MessageType>(
    connection: Connection,
    type: T,
    fields: Omit<MessageOf<T>, "v" | "type">,
  ): void {
    connection.send(JSON.stringify(createMessage(type, fields)));
  }

  private relay(message: Message, from: Connection): void {
    const route = ROUTES[message.type];
    this.sendTo(route.to, message, from, route.cameraImage);
  }

  private sendTo(
    components: readonly Component[],
    message: Message,
    except?: Connection,
    cameraImage = false,
  ): void {
    if (components.length === 0) return;
    const text = JSON.stringify(message);
    for (const [connection, info] of this.clients) {
      if (connection === except || !info.component) continue;
      if (!components.includes(info.component)) continue;
      if (!mayReceive(info, cameraImage)) continue;
      connection.send(text);
    }
  }
}

const ALL_COMPONENTS: readonly Component[] = ["vision", "game", "panel", "server", "tool"];

/** Staff commands worth a line in the server log, to explain what happened later. */
const LOGGED_COMMANDS: ReadonlySet<MessageType> = new Set([
  "set_mode",
  "reset_mode",
  "end_game",
  "go_to_lobby",
  "close_exhibit",
  "set_detector",
  "relearn_background",
  "set_explain_view",
  "set_preview",
  "request_corners",
]);

/** Whether two statuses say the same, apart from the time and the detection rate, which always vary. */
function sameStatus(before: Status | undefined, after: Status): boolean {
  const steady = (status: Status) => JSON.stringify({ ...status, t: 0, detection_rate: 0 });
  return before !== undefined && steady(before) === steady(after);
}

/**
 * Panels get nothing before the password, and camera images only while they
 * preview them (P-14). Camera images also go to the game page, but only on this
 * computer (SPEC.md P-6).
 */
function mayReceive(info: ClientInfo, cameraImage: boolean): boolean {
  if (info.component === "panel") return info.loggedIn && (!cameraImage || info.previewing);
  return !cameraImage || (info.component === "game" && info.onThisComputer);
}

/**
 * Compare passwords in constant time, so response timing doesn't reveal how
 * much of a guess was right. Hashing first makes both sides the same length.
 */
function samePassword(given: string, expected: string): boolean {
  const hash = (text: string) => createHash("sha256").update(text).digest();
  return timingSafeEqual(hash(given), hash(expected));
}

function label(info: ClientInfo): string {
  if (!info.component) return "unidentified client";
  return info.name ? `${info.component} (${info.name})` : info.component;
}
