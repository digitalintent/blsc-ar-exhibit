/** A sound player that makes no sound and remembers what it was asked to do. */
import type { SoundName } from "../src/sounds/picks.ts";
import type { PlayOptions, SoundPlayer } from "../src/sounds/player.ts";

export class FakePlayer implements SoundPlayer {
  played: { name: SoundName; options: PlayOptions }[] = [];
  stopped: SoundName[] = [];

  play(name: SoundName, options: PlayOptions = {}): void {
    this.played.push({ name, options });
  }

  stop(name: SoundName): void {
    this.stopped.push(name);
  }

  /** The names of the sounds played so far, in order. */
  get names(): SoundName[] {
    return this.played.map(({ name }) => name);
  }

  count(name: SoundName): number {
    return this.names.filter((other) => other === name).length;
  }

  clear(): void {
    this.played = [];
    this.stopped = [];
  }
}
