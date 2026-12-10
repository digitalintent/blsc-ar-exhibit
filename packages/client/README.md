# @blsc/client

A small WebSocket client that every TypeScript component (game, panel, developer tools) uses to talk to the server.

- Sends `hello` on every connect, then a `status` heartbeat every second.
- Reconnects automatically after a disconnect, backing off up to 5 seconds (`SPEC.md` C-1, G-7).
- Validates incoming messages against the contract and drops invalid ones instead of crashing.

Uses the standard `WebSocket` built into browsers and Node.js 22+.
