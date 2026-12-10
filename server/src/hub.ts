/**
 * The message hub (SPEC.md S-2, S-4). Keeps track of connected clients,
 * relays messages according to ROUTES, and tells operator panels who is
 * connected.
 *
 * The hub works with a tiny `Connection` interface instead of real sockets,
 * so it can be tested without a network.
 */
import { createMessage, parseMessage, type Message, type Status } from "@blsc/contract";
import { ROUTES } from "./routes.ts";
import type { ConfigStore } from "./store.ts";

export interface Connection {
  send(text: string): void;
}

type Component = Status["component"];

interface ClientInfo {
  /** Unknown until the client sends `hello`. */
  component?: Component;
  name?: string;
  lastSeen: number;
  status?: Status;
}

export class Hub {
  private readonly clients = new Map<Connection, ClientInfo>();
  private readonly store: ConfigStore;
  private readonly now: () => number;
  private readonly log: (text: string) => void;

  constructor(
    store: ConfigStore,
    now: () => number = () => Date.now() / 1000,
    log: (text: string) => void = console.log,
  ) {
    this.store = store;
    this.now = now;
    this.log = log;
  }

  addClient(connection: Connection): void {
    this.clients.set(connection, { lastSeen: this.now() });
  }

  removeClient(connection: Connection): void {
    const info = this.clients.get(connection);
    this.clients.delete(connection);
    if (info?.component) {
      this.log(`${label(info)} disconnected`);
      this.broadcastConnections();
    }
  }

  /** Handle one incoming text message from a client. Never throws. */
  receive(connection: Connection, text: string): void {
    const info = this.clients.get(connection);
    if (!info) return;
    info.lastSeen = this.now();

    const result = parseMessage(text);
    if (!result.ok) {
      this.log(`Dropped message from ${label(info)}: ${result.error}`);
      return;
    }
    const message = result.message;

    if (ROUTES[message.type].handledByServer) this.handle(connection, info, message);
    this.relay(message, connection);
  }

  /** Send the current connection list to every panel (SPEC.md S-4). */
  broadcastConnections(): void {
    const message = createMessage("connections", {
      t: this.now(),
      components: [...this.clients.values()]
        .filter((info) => info.component)
        .map((info) => ({
          component: info.component!,
          connected: true,
          last_seen: info.lastSeen,
          ...(info.name ? { name: info.name } : {}),
          ...(info.status ? { status: info.status } : {}),
        })),
    });
    this.sendTo(["panel"], message);
  }

  private handle(connection: Connection, info: ClientInfo, message: Message): void {
    switch (message.type) {
      case "hello":
        info.component = message.component;
        if (message.name) info.name = message.name;
        this.log(`${label(info)} connected`);
        this.onHello(connection, info);
        this.broadcastConnections();
        break;
      case "status":
        info.status = message;
        break;
      case "set_calibration":
        this.store.setCalibration(message.corners);
        this.log("Calibration saved");
        break;
    }
  }

  /** Bring a newly connected component up to date. */
  private onHello(connection: Connection, info: ClientInfo): void {
    const { calibration } = this.store.get();
    if (info.component === "game" && calibration) {
      connection.send(JSON.stringify(createMessage("set_calibration", { corners: calibration })));
    }
  }

  private relay(message: Message, from: Connection): void {
    this.sendTo(ROUTES[message.type].to, message, from);
  }

  private sendTo(components: readonly Component[], message: Message, except?: Connection): void {
    if (components.length === 0) return;
    const text = JSON.stringify(message);
    for (const [connection, info] of this.clients) {
      if (connection === except || !info.component) continue;
      if (components.includes(info.component)) connection.send(text);
    }
  }
}

function label(info: ClientInfo): string {
  if (!info.component) return "unidentified client";
  return info.name ? `${info.component} (${info.name})` : info.component;
}
