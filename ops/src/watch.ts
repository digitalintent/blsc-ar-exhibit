/**
 * Notices a child that is still running but no longer doing its job (SPEC.md
 * R-2). It's used for the kiosk browser: when the game page crashes, the
 * browser stays open showing an error, so there's no exit to react to.
 */

/** What a check found. "unknown" means it couldn't tell, so nothing is done. */
export type Presence = "present" | "missing" | "unknown";

export interface WatchSpec {
  /** What is being looked for, for the log: "the game page". */
  what: string;
  check: (signal: AbortSignal) => Promise<Presence>;
  everyMs: number;
  /** Restart after it has been missing this long. */
  missingMs: number;
  /** The same, for a fresh start that hasn't shown up yet: allows for a slow one. */
  startupMs: number;
}

/**
 * The bookkeeping for one child. It only ever asks for a restart once the
 * thing has been seen at least once: a setup where it never appears (say the
 * game isn't built) is left alone rather than restarted for ever.
 */
export class Watch {
  private readonly spec: WatchSpec;
  /** Seen at least once, by any start of this child. */
  private everSeen = false;
  private startedAt = 0;
  /** When the current start last had it, if it has. */
  private seenAt: number | undefined;
  private missingSince: number | undefined;

  constructor(spec: WatchSpec) {
    this.spec = spec;
  }

  /** The child has (re)started. */
  started(now: number): void {
    this.startedAt = now;
    this.seenAt = undefined;
    this.missingSince = undefined;
  }

  /** Take in one check. Returns why to restart, or undefined to carry on. */
  observe(presence: Presence, now: number): string | undefined {
    if (presence !== "missing") {
      // Only time we know it was missing counts, so a server restart starts afresh.
      this.missingSince = undefined;
      if (presence === "present") {
        this.everSeen = true;
        this.seenAt = now;
      }
      return undefined;
    }
    this.missingSince ??= now;
    if (!this.everSeen) return undefined;
    const allowed = this.seenAt === undefined ? this.spec.startupMs : this.spec.missingMs;
    const missingFor = now - this.missingSince;
    if (missingFor < allowed) return undefined;
    const since = this.seenAt === undefined ? "since it started" : "after being connected";
    return `${this.spec.what} has been missing for ${Math.round(missingFor / 1000)} s ${since}`;
  }

  /**
   * How long this start did its job, for the backoff: a start that never
   * showed up counts as none, so repeated failures wait longer and longer.
   */
  workedForMs(): number {
    return this.seenAt === undefined ? 0 : this.seenAt - this.startedAt;
  }
}
