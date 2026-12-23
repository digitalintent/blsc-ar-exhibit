/**
 * The game's reaction to messages from the server and to the people on the
 * floor, and what it reports back in its status heartbeat. It runs the shell
 * and starts and stops the modes' scenes. No Phaser here, so it can be tested.
 */
import type { StatusFields } from "@blsc/client";
import type { Message } from "@blsc/contract";
import { ExplainView } from "./explain.ts";
import type { Floor } from "./floor.ts";
import type { ModeInfo, ModeReport } from "./modes/api.ts";
import type { ScreenSize } from "./screen.ts";
import { TodaysBest, type Entry } from "./shell/best.ts";
import { anyoneIn, Dwell, type Circle } from "./shell/dwell.ts";
import { finishSpotOn } from "./shell/finish.ts";
import { Stage } from "./shell/layout.ts";
import { Lobby } from "./shell/lobby.ts";
import { Shell, type ShellState } from "./shell/state.ts";
import { FINISH_DWELL_SECONDS } from "./shell/timings.ts";
import { Tutorial } from "./shell/tutorial.ts";

/** Starts and stops mode scenes. Separate from Phaser, so this can be tested. */
export interface SceneControl {
  /** Start the mode's scene afresh. */
  start(id: string): void;
  pause(id: string): void;
  resume(id: string): void;
  stop(id: string): void;
}

/**
 * If no frame has been drawn for this long, the picture on the wall has
 * stopped: report it in status so staff see it on the panel.
 */
export const FROZEN_AFTER_SECONDS = 2;

/**
 * If no frame has been drawn for this long, reload the page (main.ts).
 *
 * Why this is needed: Phaser draws each frame from the browser's
 * requestAnimationFrame, and only asks for the next frame once the current
 * one has finished. If anything throws while a frame is being drawn (a bug
 * in a mode, say), the next frame is never asked for and the picture freezes
 * for good. The status heartbeat runs on its own timer, so it would keep
 * saying all is well, and the browser is still running, so the supervisor
 * wouldn't restart it. Reloading starts the game afresh; the error itself is
 * in the browser's log.
 */
export const RELOAD_AFTER_SECONDS = 5;

export class GameController {
  readonly floor: Floor;
  /** Which state the shell is in (SPEC.md 7.9). */
  readonly shell: Shell;
  /** Where the floor and the yellow panels are on the screen. */
  readonly stage = new Stage();
  /** What visitors are doing in the tutorial and the lobby. New for each visit to them. */
  tutorial = new Tutorial();
  lobby = new Lobby();
  finish = new Dwell(FINISH_DWELL_SECONDS);
  /** What the game being played last reported, kept for the wrap-up. */
  report: ModeReport = {};
  readonly best: TodaysBest;
  /** What the group that just played got on today's best, if they scored. */
  entry: Entry | null = null;
  readonly modes: readonly ModeInfo[];
  /** The how-it-works view (G-9). */
  readonly explain = new ExplainView();
  /** Why the latest calibration or floor size was refused, by which one it was. */
  private readonly problems = new Map<string, string>();
  /** Whether staff have the finish spot turned on (SH-8). */
  private finishSpotOn = true;
  private readonly scenes: SceneControl;
  /** The mode whose scene exists now, playing or paused. */
  private running: string | null = null;
  /** When the last frame was drawn, in seconds. Undefined before the first one. */
  private lastFrameAt: number | undefined;

  /** @param modes Every mode there is, in lobby order. */
  constructor(
    floor: Floor,
    modes: readonly ModeInfo[],
    scenes: SceneControl,
    best = new TodaysBest(),
  ) {
    this.best = best;
    this.floor = floor;
    this.modes = modes;
    this.scenes = scenes;
    this.shell = new Shell(
      modes.map(({ id, fewestPeople = 1, inLobby = true }) => ({ id, fewestPeople, inLobby })),
      (from, to) => this.shellChanged(from, to),
    );
  }

  /** The modes visitors can pick, in order. */
  get lobbyModes(): readonly ModeInfo[] {
    return this.modes.filter((mode) => mode.inLobby !== false);
  }

  /**
   * The area of the finish spot during this game, or null if it has none.
   * It keeps its place while how-it-works hides it, so modes don't move things.
   */
  get finishArea(): Circle | null {
    const { mode, lockedMode, floorChoices } = this.shell;
    const info = this.modes.find(({ id }) => id === mode);
    const wanted = this.finishSpotOn && floorChoices && lockedMode === null;
    return wanted && info?.finishSpot !== false ? finishSpotOn(this.floor.size) : null;
  }

  /** The finish spot if visitors can use it now, or null. */
  get finishSpot(): Circle | null {
    // The how-it-works picture covers that corner.
    const usable = this.shell.state === "playing" && !this.explain.enabled;
    return usable ? this.finishArea : null;
  }

  /** Act on one message from the server. `now` is in seconds. */
  handle(message: Message, now: number): void {
    switch (message.type) {
      case "detections":
        this.floor.update(message, now);
        this.explain.takeDetections(message, now);
        break;
      case "explain_frame":
        this.explain.takePicture(message, now);
        break;
      case "set_explain_view":
        this.explain.setEnabled(message.enabled);
        break;
      case "settings":
        this.checked("Floor size", this.floor.setSize(message.settings.floor));
        this.checked("Floor rotation", this.floor.setRotation(message.settings.floor_rotation));
        this.shell.setAttractDelay(message.settings.attract_after_seconds);
        this.finishSpotOn = message.settings.finish_spot;
        this.shell.setTutorial(message.settings.tutorial);
        this.shell.setFloorChoices(message.settings.floor_choices);
        this.shell.setLockedMode(message.settings.locked_mode);
        this.explain.setExplainRate(message.settings.explain_rate);
        break;
      case "set_calibration":
        this.checked("Calibration", this.floor.setCorners(message.corners));
        break;
      case "set_mode":
        this.shell.staffChooseMode(message.mode);
        break;
      case "reset_mode":
        this.shell.restartGame();
        break;
      case "end_game":
        this.shell.endGame();
        break;
      case "go_to_lobby":
        this.shell.goToLobby();
        break;
      default:
        // Other messages are for other components.
        break;
    }
  }

  /**
   * Call every frame, after the floor has moved its markers and before
   * anything is drawn. `now` is in seconds.
   */
  tick(now: number, screen: ScreenSize): void {
    const dt = Math.max(now - (this.lastFrameAt ?? now), 0);
    this.lastFrameAt = now;
    this.shell.update(this.floor.people(now).length, this.floor.isLive(now), dt);
    if (this.shell.floorChoices) this.updateChoices(now, dt);
    if (this.report.finished) this.shell.endGame();

    const { state } = this.shell;
    this.stage.update(state === "intro" || state === "playing", this.floor.size, screen, dt);
  }

  /** Whoever is standing in a circle: the tutorial's, the lobby's or the finish spot. */
  private updateChoices(now: number, dt: number): void {
    const people = this.floor.peopleInsideTape(now);
    const size = this.floor.size;
    if (this.shell.state === "tutorial") {
      if (this.tutorial.update(people, size, dt)) this.shell.finishTutorial();
    } else if (this.shell.state === "lobby") {
      const ids = this.lobbyModes.map((mode) => mode.id);
      const chosen = this.lobby.update(people, ids, (id) => this.shell.canChoose(id), size, dt);
      if (chosen) this.shell.chooseGame(chosen);
    } else if (this.shell.state === "playing") {
      const spot = this.finishSpot;
      if (!spot) this.finish = new Dwell(FINISH_DWELL_SECONDS);
      else if (this.finish.update(anyoneIn(people, spot), dt)) this.shell.endGame();
    }
  }

  private saveScore(): void {
    const { mode } = this.shell;
    const score = this.report.score?.value ?? 0;
    // Nobody needs to see themselves last with nothing.
    this.entry = mode !== null && score > 0 ? this.best.add(mode, score) : null;
  }

  /** The shell moved to another state: see "What a change means" in `shell/state.ts`. */
  private shellChanged(from: ShellState, to: ShellState): void {
    if (to === "tutorial" && from !== "camera_lost") this.tutorial = new Tutorial();
    if (to === "lobby") this.lobby = new Lobby();
    // A game counts if it finished or its group walked off. Not if staff
    // switched to something else, or the camera was lost for long (SH-9, SH-11).
    if (from === "playing" && (to === "wrap_up" || to === "attract")) this.saveScore();

    const mode = this.shell.mode;
    if (to === "playing" && mode) {
      if (from === "camera_lost") {
        this.scenes.resume(mode);
        return;
      }
      this.report = {};
      this.finish = new Dwell(FINISH_DWELL_SECONDS);
      this.running = mode;
      this.scenes.start(mode);
    } else if (this.running && to === "camera_lost") {
      this.scenes.pause(this.running);
    } else if (this.running) {
      this.scenes.stop(this.running);
      this.running = null;
    }
  }

  /**
   * Browsers stop drawing pages that can't be seen (another tab in front, a
   * minimised window). That's on purpose, not a freeze, so call this while
   * the page is hidden to keep the clock from running out.
   */
  pageHidden(now: number): void {
    this.lastFrameAt = now;
  }

  /** True if no frame has been drawn for `seconds` (see RELOAD_AFTER_SECONDS). */
  stoppedDrawing(now: number, seconds: number): boolean {
    return this.lastFrameAt !== undefined && now - this.lastFrameAt > seconds;
  }

  /** The game's part of the status heartbeat (SPEC.md S-4, P-5). `now` is in seconds. */
  status(now: number = Date.now() / 1000): StatusFields {
    const problems = [...this.problems.values()];
    if (this.stoppedDrawing(now, FROZEN_AFTER_SECONDS)) {
      problems.unshift("The game has stopped drawing; reloading it.");
    }
    const status: StatusFields = {
      ok: problems.length === 0,
      modes: this.modes.map(({ id, name, category, description }) => ({
        id,
        name,
        category,
        description,
      })),
      explain_view: this.explain.enabled,
      shell_state: this.shell.state,
    };
    if (this.shell.mode) status.mode = this.shell.mode;
    // The contract allows status messages up to 500 characters.
    if (problems.length > 0) status.message = problems.join(" ").slice(0, 500);
    return status;
  }

  private checked(what: string, result: { ok: true } | { ok: false; reason: string }): void {
    if (result.ok) {
      this.problems.delete(what);
      return;
    }
    const problem = `${what} refused, keeping the previous one: ${result.reason}`;
    this.problems.set(what, problem);
    console.warn(problem);
  }
}
