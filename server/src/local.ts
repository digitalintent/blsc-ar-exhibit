/**
 * Is this connection from a page or program on the exhibit computer itself?
 *
 * Camera images go to the game page without a password, so only the game page
 * on this computer may have them (SPEC.md P-6). Two things must both be true:
 *
 *   1. The connection comes from this computer: from a loopback address, or
 *      from the same address it arrived on (the kiosk browser does that when
 *      HOST is one of this computer's network addresses).
 *   2. If a web page opened it, the page also came from this computer.
 *      Browsers always say where a page came from (the Origin header) and a
 *      page can't change it, so this keeps out other websites open in a
 *      browser here. Programs that aren't browsers send no Origin.
 *
 * What this can't stop: a program or another user on this computer, and
 * anything that forwards connections through it (a proxy, a port forward, or
 * a Vite dev server started with --host). Their connections look local.
 */
import type { IncomingMessage } from "node:http";

export function isOnThisComputer(request: IncomingMessage, configuredHost: string): boolean {
  const from = plainAddress(request.socket.remoteAddress ?? "");
  const to = plainAddress(request.socket.localAddress ?? "");
  if (!from || !(isLoopback(from) || from === to)) return false;

  const { origin } = request.headers;
  if (origin === undefined) return true;
  const page = originHost(origin);
  if (!page) return false;
  return (
    page === "localhost" || isLoopback(page) || page === to || page === ownName(configuredHost)
  );
}

/** An IPv4 address can arrive written as IPv6, such as "::ffff:127.0.0.1". */
function plainAddress(address: string): string {
  return address.replace(/^::ffff:(?=\d+\.)/i, "");
}

function isLoopback(address: string): boolean {
  return address === "::1" || /^127\.\d+\.\d+\.\d+$/.test(address);
}

/** The host name in an Origin header, or undefined for "null" and nonsense. */
function originHost(origin: string): string | undefined {
  try {
    return new URL(origin).hostname.replace(/^\[|\]$/g, "") || undefined;
  } catch {
    return undefined;
  }
}

/** HOST, if it names this computer in particular rather than every address. */
function ownName(host: string): string | undefined {
  return host === "0.0.0.0" || host === "::" ? undefined : host.toLowerCase();
}
