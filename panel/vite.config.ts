// Dev server for the operator panel. In production the server serves it at
// /panel/. /ws is forwarded to the server so the page connects the same way
// in development and on the exhibit.
import { defineConfig } from "vite";

export default defineConfig({
  base: "/panel/",
  server: {
    port: 5174,
    proxy: { "/ws": { target: "ws://127.0.0.1:8080", ws: true } },
  },
});
