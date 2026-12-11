// Dev server for the mouse and touch stand-in. It's a developer tool, so the
// exhibit server never serves it. /ws is forwarded to the server, the same as
// for the game and panel.
import { defineConfig } from "vite";

export default defineConfig({
  server: {
    port: 5175,
    proxy: { "/ws": { target: "ws://127.0.0.1:8080", ws: true } },
  },
});
