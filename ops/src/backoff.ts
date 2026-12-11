/**
 * How long to wait before restarting a child that stopped (SPEC.md R-2).
 *
 * The first restart waits 1 s, then 2 s, 4 s, ... up to 30 s, so a component
 * that crashes straight away doesn't spin the CPU. Once a child has run for a
 * minute without trouble, the wait goes back to 1 s.
 */
export interface BackoffOptions {
  /** Wait before the first restart. */
  initialMs: number;
  /** Longest wait between restarts. */
  maxMs: number;
  /** A child that ran at least this long counts as stable: the wait resets. */
  stableMs: number;
}

export const DEFAULT_BACKOFF: BackoffOptions = {
  initialMs: 1_000,
  maxMs: 30_000,
  stableMs: 60_000,
};

export class Backoff {
  private readonly options: BackoffOptions;
  private nextMs: number;

  constructor(options: BackoffOptions = DEFAULT_BACKOFF) {
    this.options = options;
    this.nextMs = options.initialMs;
  }

  /** The wait before restarting a child that ran for `uptimeMs`, doubling each time. */
  delayAfter(uptimeMs: number): number {
    if (uptimeMs >= this.options.stableMs) this.nextMs = this.options.initialMs;
    const delay = this.nextMs;
    this.nextMs = Math.min(delay * 2, this.options.maxMs);
    return delay;
  }
}
