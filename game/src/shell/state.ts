/**
 * Which state the shell is in, and when it moves to another (SPEC.md SH-1,
 * SH-2, SH-10, SH-11, SH-13). No Phaser here, so it can be tested with fake
 * time and simulated people.
 *
 *   attract → tutorial → lobby → intro → playing → wrap_up → lobby → …
 *
 * When everyone leaves, a game counts down to its wrap-up, and anything else
 * goes back to attract. A lost camera leads to camera_lost. With a locked
 * mode, the lobby is skipped. A guide, such as how it works, skips the wrap-up.
 *
 * This class only decides. Drawing the states, filling the circles people
 * stand in and running the game's scene happen elsewhere. They tell this
 * class what happened (`chooseGame`, `endGame` and so on), and hear about
 * every change through `onChange`.
 *
 * WHAT A CHANGE MEANS FOR THE GAME'S SCENE
 *
 *   intro → playing          start it afresh
 *   leaving starts or stops  pause it, or carry on
 *   playing → camera_lost    pause it
 *   camera_lost → playing    carry on
 *   anything else            stop it, if there is one
 */
import {
  CAMERA_BACK_WITHIN_SECONDS,
  FIRST_DETECTIONS_WITHIN_SECONDS,
  GAME_EMPTY_SECONDS,
  INTRO_SECONDS,
  LEAVING_SECONDS,
  LOBBY_SECONDS,
  LOBBY_WITHOUT_CHOICES_SECONDS,
  LOOK_FOR_PEOPLE_SECONDS,
  MENU_EMPTY_SECONDS,
  STAFF_STEP_ON_SECONDS,
  STEP_ON_SECONDS,
  TUTORIAL_SECONDS,
  TUTORIAL_WITHOUT_CHOICES_SECONDS,
  WRAP_UP_SECONDS,
} from "./timings.ts";

export type ShellState =
  "attract" | "tutorial" | "lobby" | "intro" | "playing" | "wrap_up" | "camera_lost";

/** What the shell needs to know about a mode to offer it. */
export interface ShellMode {
  id: string;
  /** The fewest people it can be played with. */
  fewestPeople: number;
  /** Whether visitors can pick it. Staff can start any mode. */
  inLobby: boolean;
  /** An explanation, with no result to show afterwards. */
  guide?: boolean;
}

/** Called after every change. From and to can be the same, such as a restarted intro. */
export type ShellListener = (from: ShellState, to: ShellState) => void;

export class Shell {
  private readonly modes: readonly ShellMode[];
  private readonly onChange: ShellListener;

  private current: ShellState = "attract";
  private currentMode: string | null = null;
  /** Seconds spent in the current state, not counting a lost camera. */
  private elapsed = 0;

  // Settings staff can change.
  private tutorialOn = true;
  private choices = true;
  private locked: string | null = null;

  // What's been seen on the floor.
  private people = 0;
  /** Seconds nobody has been there. Below 0 while staff are waiting for people to step on. */
  private emptyFor = 0;
  private occupiedFor = 0;
  private hasSeenFloor = false;
  /** People were already there when the page loaded, so they know the tutorial (SH-13). */
  private skipTutorial = false;

  // While the camera is lost.
  private lostFor = 0;
  private backFor = 0;
  /**
   * Where to carry on, and how far through that state we were. If staff chose
   * it, go there however long the camera was lost and whoever is on the floor.
   */
  private resume: { state: ShellState; elapsed: number; byStaff: boolean } = {
    state: "attract",
    elapsed: 0,
    byStaff: false,
  };

  /** @param modes Every mode there is, in lobby order. */
  constructor(modes: readonly ShellMode[], onChange: ShellListener = () => {}) {
    this.modes = modes;
    this.onChange = onChange;
  }

  get state(): ShellState {
    return this.current;
  }

  /** The game being introduced or played, or the last one that was. */
  get mode(): string | null {
    return this.currentMode;
  }

  /** The mode staff have locked the exhibit to, or null if visitors choose (SH-10). */
  get lockedMode(): string | null {
    return this.locked;
  }

  /** Seconds in the current state. Doesn't move while the camera is lost. */
  get timeInState(): number {
    return this.elapsed;
  }

  /**
   * Everyone has left the game, so it's paused: seconds until it ends, or null
   * (SH-8). It carries on as soon as someone steps back on.
   */
  get leavingIn(): number | null {
    if (this.current !== "playing" || this.emptyFor < GAME_EMPTY_SECONDS) return null;
    return Math.max(GAME_EMPTY_SECONDS + LEAVING_SECONDS - this.emptyFor, 0);
  }

  // --- Settings -----------------------------------------------------------

  /** Turning it off while it's showing moves on from it. */
  setTutorial(on: boolean): void {
    this.tutorialOn = on;
    if (!on) this.finishTutorial();
  }

  /** Whether visitors choose by standing in circles (SH-4). */
  get floorChoices(): boolean {
    return this.choices;
  }

  /** Turned off, the tutorial and the lobby move on by themselves, and sooner. */
  setFloorChoices(on: boolean): void {
    this.choices = on;
  }

  /** How long the lobby waits before it picks a game itself. */
  get lobbySeconds(): number {
    return this.choices ? LOBBY_SECONDS : LOBBY_WITHOUT_CHOICES_SECONDS;
  }

  /**
   * Lock the exhibit to one mode, or unlock it with null. Locking interrupts
   * the lobby or a different game. Unlocking lets the current game finish.
   * An unknown mode unlocks, so visitors can still play something.
   */
  setLockedMode(id: string | null): void {
    if (id !== null && !this.find(id)) {
      console.warn(`Can't lock to unknown mode "${id}", so visitors can choose.`);
      id = null;
    }
    // Settings are sent again whenever any of them changes. Only react to a
    // new lock, or saving another setting would interrupt a game.
    if (id === this.locked) return;
    this.locked = id;
    if (id === null) return;

    const state = this.stateBehindCameraLost();
    const inAnotherGame = (state === "intro" || state === "playing") && this.currentMode !== id;
    if (state === "lobby" || inAnotherGame) this.staffGoTo("intro", id);
  }

  // --- Things visitors do ---------------------------------------------------

  /** Someone completed or skipped the tutorial. */
  finishTutorial(): void {
    if (this.current === "tutorial") this.goToGames();
  }

  /** Whether visitors could start this game now, with the people on the floor (SH-6). */
  canChoose(id: string): boolean {
    const mode = this.find(id);
    return mode !== undefined && mode.inLobby && this.people >= mode.fewestPeople;
  }

  /** Someone chose a game in the lobby. */
  chooseGame(id: string): void {
    if (this.current === "lobby" && this.canChoose(id)) this.startIntro(id);
  }

  /** The game finished, or staff ended it. */
  endGame(): void {
    if (this.current !== "playing") return;
    if (this.find(this.currentMode ?? "")?.guide) this.moveOn();
    else this.enter("wrap_up");
  }

  // --- Things staff do --------------------------------------------------------

  /** Start any mode, once. Afterwards the lobby or the locked mode follows. */
  staffChooseMode(id: string): void {
    if (!this.find(id)) {
      console.warn(`Ignoring request for unknown mode "${id}".`);
      return;
    }
    this.staffGoTo("intro", id);
  }

  /** Start the current game again, from its intro. */
  restartGame(): void {
    const state = this.stateBehindCameraLost();
    if (state === "intro" || state === "playing") this.staffGoTo("intro", this.currentMode);
  }

  /** There's no lobby while a mode is locked, so then this does nothing. */
  goToLobby(): void {
    if (this.locked === null) this.staffGoTo("lobby", this.currentMode);
  }

  // --- Every frame ------------------------------------------------------------

  /**
   * Call every frame.
   *
   * @param people How many people are on the floor now.
   * @param visionLive Whether detections are arriving.
   * @param dt Seconds since the last frame.
   */
  update(people: number, visionLive: boolean, dt: number): void {
    if (!visionLive) {
      this.updateWithoutCamera(dt);
      return;
    }

    if (!this.hasSeenFloor) {
      this.hasSeenFloor = true;
      this.skipTutorial = people > 0;
    }
    this.people = people;

    if (this.current === "camera_lost") {
      this.updateCameraBack(dt);
      return;
    }

    this.emptyFor = people === 0 ? this.emptyFor + dt : 0;
    if (this.leavingIn === null) this.elapsed += dt;
    this.occupiedFor = people === 0 ? 0 : this.occupiedFor + dt;

    if (this.current === "attract") {
      this.updateAttract();
    } else if (this.current === "playing") {
      if (this.leavingIn === 0) this.endGame();
    } else if (this.current === "wrap_up") {
      // The result is always shown to its end, even if everyone has left.
      if (this.elapsed >= WRAP_UP_SECONDS) this.moveOn();
    } else if (this.emptyFor >= MENU_EMPTY_SECONDS) {
      this.enter("attract");
    } else {
      this.checkTimeUp();
    }
  }

  /** After a game, or an explanation. */
  private moveOn(): void {
    if (this.emptyFor >= MENU_EMPTY_SECONDS) this.enter("attract");
    else this.goToGames();
  }

  private updateAttract(): void {
    if (this.people === 0) this.skipTutorial = false;
    if (this.occupiedFor < STEP_ON_SECONDS) return;
    if (this.tutorialOn && !this.skipTutorial) this.enter("tutorial");
    else this.goToGames();
  }

  private checkTimeUp(): void {
    const tutorialSeconds = this.choices ? TUTORIAL_SECONDS : TUTORIAL_WITHOUT_CHOICES_SECONDS;
    if (this.current === "tutorial" && this.elapsed >= tutorialSeconds) this.goToGames();
    else if (this.current === "lobby" && this.elapsed >= this.lobbySeconds) this.pickNextGame();
    else if (this.current === "intro" && this.elapsed >= INTRO_SECONDS) this.enter("playing");
  }

  /** The game the lobby picks if nobody chooses: the next in order that enough people are here for. */
  get nextGame(): string | null {
    const last = this.modes.findIndex((mode) => mode.id === this.currentMode);
    const fromNext = [...this.modes.slice(last + 1), ...this.modes.slice(0, last + 1)];
    return fromNext.find((mode) => this.canChoose(mode.id))?.id ?? null;
  }

  private pickNextGame(): void {
    const next = this.nextGame;
    if (next) this.startIntro(next);
    // No game fits: keep waiting, and give anyone who joins time to choose.
    else this.elapsed = 0;
  }

  // --- The camera (SH-11) -------------------------------------------------------

  private updateWithoutCamera(dt: number): void {
    if (this.current === "camera_lost") {
      this.lostFor += dt;
      this.backFor = 0;
      return;
    }
    if (!this.hasSeenFloor) {
      this.elapsed += dt;
      if (this.elapsed < FIRST_DETECTIONS_WITHIN_SECONDS) return;
    }
    this.resume = { state: this.current, elapsed: this.elapsed, byStaff: false };
    this.lostFor = 0;
    this.backFor = 0;
    this.enter("camera_lost");
  }

  private updateCameraBack(dt: number): void {
    const { state, elapsed, byStaff } = this.resume;
    if (byStaff) {
      this.enter(state);
    } else if (this.lostFor > CAMERA_BACK_WITHIN_SECONDS) {
      this.enter("attract");
    } else if (this.people > 0) {
      this.emptyFor = 0;
      this.enter(state);
      this.elapsed = elapsed;
    } else {
      this.backFor += dt;
      if (this.backFor >= LOOK_FOR_PEOPLE_SECONDS) this.enter("attract");
    }
  }

  /** The current state, or the one waiting for the camera to come back. */
  private stateBehindCameraLost(): ShellState {
    return this.current === "camera_lost" ? this.resume.state : this.current;
  }

  // --- Moving between states ------------------------------------------------------

  /** After the tutorial or a game: the lobby, or straight to the locked mode. */
  private goToGames(): void {
    if (this.locked === null) this.enter("lobby");
    else this.startIntro(this.locked);
  }

  private startIntro(id: string): void {
    this.currentMode = id;
    this.enter("intro");
  }

  /** Staff can act at any time. With the camera lost, it happens once it's back. */
  private staffGoTo(state: ShellState, mode: string | null): void {
    this.currentMode = mode;
    // Staff may do this with nobody on the floor. Give people the full time
    // to step on, instead of going straight back to attract.
    this.emptyFor = -STAFF_STEP_ON_SECONDS;
    if (this.current === "camera_lost") this.resume = { state, elapsed: 0, byStaff: true };
    else this.enter(state);
  }

  private enter(state: ShellState): void {
    const from = this.current;
    this.current = state;
    this.elapsed = 0;
    // Leaving attract always takes someone new stepping on.
    this.occupiedFor = 0;
    this.onChange(from, state);
  }

  private find(id: string): ShellMode | undefined {
    return this.modes.find((mode) => mode.id === id);
  }
}
