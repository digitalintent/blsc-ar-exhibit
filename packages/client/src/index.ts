/**
 * Reconnecting WebSocket client for talking to the server (SPEC.md C-1).
 *
 * Every TypeScript component uses this: the game, the operator panel and
 * developer tools such as bots. It:
 *
 *   1. connects to the server and sends `hello` saying which component it is,
 *   2. sends a `status` heartbeat every second, and whenever `sendStatus` is called,
 *   3. passes valid incoming messages to `onMessage` and drops invalid ones,
 *   4. reconnects after any disconnect, waiting a little longer each time
 *      (up to 5 seconds), so it recovers without anyone touching it.
 */
import {
  createMessage,
  parseMessage,
  type Message,
  type MessageOf,
  type Status,
} from "@blsc/contract";

type Component = MessageOf<"hello">["component"];

/** The parts of a status message that the component itself fills in. */
export type StatusFields = Omit<Status, "v" | "type" | "t" | "component">;

export interface ClientOptions {
  /** WebSocket URL of the server, e.g. "ws://localhost:8080/ws". */
  url: string;
  /** Which component this client is. */
  component: Component;
  /** Optional human-readable name, e.g. "bots". */
  name?: string;
  /** Called with every valid message from the server. */
  onMessage?: (message: Message) => void;
  /** Called when the connection opens or closes. */
  onConnectionChange?: (connected: boolean) => void;
  /** Returns this component's current status for the heartbeat. Defaults to `{ ok: true }`. */
  getStatus?: () => StatusFields;
  /** How often to send the status heartbeat, in milliseconds. */
  heartbeatMs?: number;
}

export interface Client {
  /** Send a message. Returns false (and drops it) if not connected right now. */
  send(message: Message): boolean;
  /**
   * Send a status now instead of waiting for the next heartbeat. Call it
   * after acting on a staff command, so the panel shows the result at once.
   */
  sendStatus(): void;
  /** True while connected to the server. */
  readonly connected: boolean;
  /** Close the connection and stop reconnecting. */
  close(): void;
}

/**
 * The server's WebSocket URL for a page in the browser: the same host that
 * served the page, at /ws. Works both with the server and with `pnpm dev`
 * (Vite forwards /ws to the server).
 */
export function browserServerUrl(location: { protocol: string; host: string }): string {
  const protocol = location.protocol === "https:" ? "wss:" : "ws:";
  return `${protocol}//${location.host}/ws`;
}

const MIN_RETRY_MS = 500;
const MAX_RETRY_MS = 5000;

export function connect(options: ClientOptions): Client {
  const heartbeatMs = options.heartbeatMs ?? 1000;
  const getStatus = options.getStatus ?? (() => ({ ok: true }));

  let socket: WebSocket | undefined;
  let connected = false;
  let closedByUs = false;
  let retryMs = MIN_RETRY_MS;
  let retryTimer: ReturnType<typeof setTimeout> | undefined;
  let heartbeatTimer: ReturnType<typeof setInterval> | undefined;

  function send(message: Message): boolean {
    if (!socket || socket.readyState !== WebSocket.OPEN) return false;
    socket.send(JSON.stringify(message));
    return true;
  }

  function sendStatus(): void {
    send(
      createMessage("status", {
        t: Date.now() / 1000,
        component: options.component,
        ...getStatus(),
      }),
    );
  }

  function setConnected(value: boolean): void {
    if (connected === value) return;
    connected = value;
    options.onConnectionChange?.(value);
  }

  function open(): void {
    socket = new WebSocket(options.url);

    socket.addEventListener("open", () => {
      retryMs = MIN_RETRY_MS;
      const hello = createMessage("hello", { component: options.component });
      if (options.name) hello.name = options.name;
      send(hello);
      sendStatus();
      heartbeatTimer = setInterval(sendStatus, heartbeatMs);
      setConnected(true);
    });

    socket.addEventListener("message", (event) => {
      if (typeof event.data !== "string") return;
      const result = parseMessage(event.data);
      if (!result.ok) {
        console.warn(`Dropped invalid message from server: ${result.error}`);
        return;
      }
      if (result.message.type === "error") {
        // The server rejected something we sent. Worth seeing in the console.
        console.warn(`Server rejected a message: ${result.message.message}`);
      }
      options.onMessage?.(result.message);
    });

    // "close" always follows "error", so reconnecting is handled in one place.
    socket.addEventListener("close", () => {
      clearInterval(heartbeatTimer);
      setConnected(false);
      if (closedByUs) return;
      retryTimer = setTimeout(open, retryMs);
      retryMs = Math.min(retryMs * 2, MAX_RETRY_MS);
    });
    socket.addEventListener("error", () => {
      // Nothing to do here: the close handler reconnects.
    });
  }

  open();

  return {
    send,
    sendStatus,
    get connected() {
      return connected;
    },
    close() {
      closedByUs = true;
      clearTimeout(retryTimer);
      clearInterval(heartbeatTimer);
      socket?.close();
    },
  };
}
