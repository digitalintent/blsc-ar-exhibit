import { describe, expect, it } from "vitest";
import {
  isLoggedIn,
  LOGGED_OUT,
  loginLabel,
  mayShowPanel,
  nextLogin,
  type LoginState,
} from "../src/login.ts";

const auth = (password: string) => ({ v: 0, type: "auth", password });

describe("login", () => {
  it("sends auth on submit and logs in when the server agrees", () => {
    const sent = nextLogin(LOGGED_OUT, { type: "submit", password: "pw" });
    expect(sent).toEqual({ state: { kind: "waiting", password: "pw" }, send: auth("pw") });
    expect(loginLabel(sent.state)).toBe("Logging in…");

    const done = nextLogin(sent.state, { type: "auth_result", ok: true });
    expect(done).toEqual({ state: { kind: "logged-in", password: "pw" } });
    expect(isLoggedIn(done.state)).toBe(true);
    expect(loginLabel(done.state)).toBe("Logged in");
  });

  it("shows the server's reason and forgets the password on failure", () => {
    const waiting: LoginState = { kind: "waiting", password: "bad" };
    const step = nextLogin(waiting, { type: "auth_result", ok: false, message: "Wrong password." });
    expect(step).toEqual({ state: { kind: "logged-out", message: "Wrong password." } });
    expect(isLoggedIn(step.state)).toBe(false);
  });

  it("refuses empty and over-long passwords without sending", () => {
    expect(nextLogin(LOGGED_OUT, { type: "submit", password: "" })).toEqual({
      state: { kind: "logged-out", message: "Enter the password." },
    });
    const long = nextLogin(LOGGED_OUT, { type: "submit", password: "x".repeat(201) });
    expect(long.send).toBeUndefined();
  });

  it("logs in again after a reconnect, because the server forgets", () => {
    const loggedIn: LoginState = { kind: "logged-in", password: "pw" };
    const dropped = nextLogin(loggedIn, { type: "disconnected" });
    const waiting = { kind: "waiting", password: "pw", returning: true };
    expect(dropped).toEqual({ state: waiting });
    expect(isLoggedIn(dropped.state)).toBe(false); // no camera images while unsure

    const back = nextLogin(dropped.state, { type: "connected" });
    expect(back).toEqual({ state: waiting, send: auth("pw") });
  });

  it("shows the panel only after a login, and keeps it up while reconnecting (P-6)", () => {
    const waiting = nextLogin(LOGGED_OUT, { type: "submit", password: "pw" }).state;
    const offline = nextLogin(waiting, { type: "disconnected" }).state;
    const reconnected = nextLogin(offline, { type: "connected" }).state;
    for (const state of [LOGGED_OUT, waiting, offline, reconnected]) {
      expect(mayShowPanel(state)).toBe(false);
    }
    const loggedIn = nextLogin(waiting, { type: "auth_result", ok: true }).state;
    const dropped = nextLogin(loggedIn, { type: "disconnected" }).state;
    expect([loggedIn, dropped].map(mayShowPanel)).toEqual([true, true]);
    // The password was changed meanwhile.
    expect(mayShowPanel(nextLogin(dropped, { type: "auth_result", ok: false }).state)).toBe(false);
  });

  it("doesn't send anything on connect when logged out", () => {
    expect(nextLogin(LOGGED_OUT, { type: "connected" })).toEqual({ state: LOGGED_OUT });
  });

  it("ignores auth results it didn't ask for", () => {
    expect(nextLogin(LOGGED_OUT, { type: "auth_result", ok: true })).toEqual({ state: LOGGED_OUT });
  });

  it("logs out and forgets the password", () => {
    const step = nextLogin({ kind: "logged-in", password: "pw" }, { type: "logout" });
    expect(step).toEqual({ state: LOGGED_OUT });
  });
});
