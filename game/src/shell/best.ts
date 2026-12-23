/**
 * Today's best (SPEC.md SH-9): the day's scores for each game, under random
 * team names. It's kept in the browser's own storage so it survives a
 * reload, and starts empty each day. If the storage is missing, full or
 * holds nonsense, the board still works until the page reloads.
 *
 * An entry holds a team name, a score, a mode and a date, and nothing else.
 */
import { TEAM_NAMES } from "./teamNames.ts";

export interface Entry {
  team: string;
  score: number;
  mode: string;
  /** The local date, such as "2026-12-29". */
  date: string;
}

/** An entry with its place on the board, counting from 1. */
export interface Ranked extends Entry {
  place: number;
}

/** The part of the browser's localStorage used here. */
export type Store = Pick<Storage, "getItem" | "setItem">;

const STORAGE_KEY = "todays-best";
/** How many places the wrap-up shows. */
const TOP = 3;

export class TodaysBest {
  private entries: Entry[];
  private readonly store: Store | null;
  private readonly today: () => string;
  private readonly random: () => number;

  constructor(
    store: Store | null = null,
    today: () => string = localDate,
    random: () => number = Math.random,
  ) {
    this.store = store;
    this.today = today;
    this.random = random;
    this.entries = this.load();
  }

  /** Save a score under a new team name. */
  add(mode: string, score: number): Entry {
    this.forgetOtherDays();
    const entry = { team: this.newName(), score, mode, date: this.today() };
    this.entries.push(entry);
    this.save();
    return entry;
  }

  /**
   * The best three for a game, highest first, and earliest first when equal.
   * `mine` is added below them if it isn't one of them.
   */
  board(mode: string, mine: Entry | null = null): Ranked[] {
    this.forgetOtherDays();
    const ranked = this.entries
      .filter((entry) => entry.mode === mode)
      .sort((a, b) => b.score - a.score) // keeps the order of equal ones
      .map((entry, i) => ({ ...entry, place: i + 1 }));
    return ranked.filter((entry) => entry.place <= TOP || entry.team === mine?.team);
  }

  /** A name nobody has had today. Once they've all gone: "Comet 2", and so on. */
  private newName(): string {
    const taken = new Set(this.entries.map((entry) => entry.team));
    for (let round = 1; ; round += 1) {
      const names = TEAM_NAMES.map((name) => (round === 1 ? name : `${name} ${round}`));
      const free = names.filter((name) => !taken.has(name));
      const name = free[Math.floor(this.random() * free.length)];
      if (name !== undefined) return name;
    }
  }

  /** The page can stay open overnight, so check the date every time. */
  private forgetOtherDays(): void {
    const date = this.today();
    this.entries = this.entries.filter((entry) => entry.date === date);
  }

  private load(): Entry[] {
    try {
      const saved: unknown = JSON.parse(this.store?.getItem(STORAGE_KEY) ?? "[]");
      return Array.isArray(saved) ? saved.filter(isEntry) : [];
    } catch {
      console.warn("Could not read today's best, so it starts empty.");
      return [];
    }
  }

  private save(): void {
    try {
      this.store?.setItem(STORAGE_KEY, JSON.stringify(this.entries));
    } catch {
      console.warn("Could not save today's best. It will be lost if the page reloads.");
    }
  }
}

/** The browser's storage, or null where it's blocked. Even asking for it can throw. */
export function browserStore(): Store | null {
  try {
    return window.localStorage;
  } catch {
    return null;
  }
}

function isEntry(value: unknown): value is Entry {
  if (typeof value !== "object" || value === null) return false;
  const { team, score, mode, date } = value as Partial<Record<keyof Entry, unknown>>;
  return (
    typeof team === "string" &&
    typeof mode === "string" &&
    typeof date === "string" &&
    typeof score === "number" &&
    Number.isFinite(score)
  );
}

function localDate(): string {
  const now = new Date();
  const two = (value: number) => String(value).padStart(2, "0");
  return `${now.getFullYear()}-${two(now.getMonth() + 1)}-${two(now.getDate())}`;
}
