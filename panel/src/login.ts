/**
 * Staff login (SPEC.md P-6), as a small state machine with no DOM.
 *
 * The server forgets a login when the connection drops, so the panel keeps
 * the password in memory and sends it again after every reconnect. It is
 * never written to localStorage or sessionStorage: closing or reloading the
 * page logs out, which is what we want on a shared staff phone.
 *
 * `returning` marks a login being repeated after a dropped connection. The page
 * then stays up, so staff can read what's wrong (`mayShowPanel`).
 *
 *   logged-out --submit--> waiting --auth_result ok--> logged-in
 *                             |  \--auth_result fail--> logged-out (with message)
 *   logged-in --disconnected--> waiting --connected--> (sends auth again)
 */
import type { MessageOf } from "@blsc/contract";
import { auth } from "./messages.ts";

export type LoginState =
  | { kind: "logged-out"; message?: string }
  | { kind: "waiting"; password: string; returning?: true }
  | { kind: "logged-in"; password: string };

export type LoginEvent =
  | { type: "submit"; password: string }
  | { type: "auth_result"; ok: boolean; message?: string }
  | { type: "connected" }
  | { type: "disconnected" }
  | { type: "logout" };

export interface LoginStep {
  state: LoginState;
  /** A message to send to the server, if this step needs one. */
  send?: MessageOf<"auth">;
}

export const LOGGED_OUT: LoginState = { kind: "logged-out" };

/** The contract limits passwords to 200 characters. */
const MAX_PASSWORD_LENGTH = 200;

export function nextLogin(state: LoginState, event: LoginEvent): LoginStep {
  switch (event.type) {
    case "submit": {
      if (event.password.length === 0) {
        return { state: { kind: "logged-out", message: "Enter the password." } };
      }
      if (event.password.length > MAX_PASSWORD_LENGTH) {
        return { state: { kind: "logged-out", message: "That password is too long." } };
      }
      return { state: { kind: "waiting", password: event.password }, send: auth(event.password) };
    }

    case "auth_result":
      // An answer we didn't ask for (e.g. after logging out) changes nothing.
      if (state.kind !== "waiting") return { state };
      if (event.ok) return { state: { kind: "logged-in", password: state.password } };
      return {
        state: { kind: "logged-out", message: event.message ?? "Login failed." },
      };

    case "connected":
      // A new connection starts logged out on the server: log in again.
      if (state.kind === "logged-out") return { state };
      if (state.kind === "logged-in") state = { ...state, kind: "waiting", returning: true };
      return { state, send: auth(state.password) };

    case "disconnected":
      // Keep the password to log in again; until then, act as logged out.
      if (state.kind !== "logged-in") return { state };
      return { state: { kind: "waiting", password: state.password, returning: true } };

    case "logout":
      return { state: LOGGED_OUT };
  }
}

/** True when the server has accepted the password on this connection. */
export function isLoggedIn(state: LoginState): boolean {
  return state.kind === "logged-in";
}

/** True when the panel itself may be shown, not just the login (SPEC.md P-6). */
export function mayShowPanel(state: LoginState): boolean {
  return state.kind === "logged-in" || (state.kind === "waiting" && state.returning === true);
}

/** A short line for the page saying where login stands. */
export function loginLabel(state: LoginState): string {
  switch (state.kind) {
    case "logged-out":
      return "Not logged in";
    case "waiting":
      return "Logging in…";
    case "logged-in":
      return "Logged in";
  }
}
