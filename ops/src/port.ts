/**
 * Notices another copy of the exhibit already using our port, such as one a
 * developer started with `pnpm dev`.
 *
 * Without this check the kiosk would show the other copy's game, vision would
 * report to it, and "Close the arcade" would ask it and be refused.
 */
import { connect } from "node:net";
import { setTimeout as sleep } from "node:timers/promises";

/** How `main.ts` exits when the port is taken. start.cmd then tells staff. */
export const PORT_TAKEN_EXIT_CODE = 3;

/**
 * Whether something answers at a web address on this computer. We connect
 * instead of trying to listen: Windows lets one program listen on 0.0.0.0 and
 * another on 127.0.0.1 with the same port, so listening would prove nothing.
 */
export function isAnswering(url: string, timeoutMs = 1_000): Promise<boolean> {
  const { hostname, port } = new URL(url);
  return new Promise((resolve) => {
    const socket = connect({ host: hostname.replace(/^\[|\]$/g, ""), port: Number(port || 80) });
    const finish = (answer: boolean) => {
      socket.destroy();
      resolve(answer);
    };
    socket.setTimeout(timeoutMs, () => finish(false));
    socket.on("connect", () => finish(true));
    socket.on("error", () => finish(false));
  });
}

/** Give a server that is just closing a moment to go. False if it's still there. */
export async function waitUntilFree(url: string, waitMs = 10_000): Promise<boolean> {
  const deadline = Date.now() + waitMs;
  while (await isAnswering(url)) {
    if (Date.now() >= deadline) return false;
    await sleep(250);
  }
  return true;
}
