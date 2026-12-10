// Dev server for the game page. /ws is forwarded to the server so the page
// connects the same way in development and on the exhibit.
import { defineConfig } from "vite";

export default defineConfig({
  // Phaser alone is over 1 MB. That's fine: pages are served from the exhibit
  // computer itself, never over the internet.
  build: { chunkSizeWarningLimit: 2000 },
  server: {
    port: 5173,
    proxy: { "/ws": { target: "ws://127.0.0.1:8080", ws: true } },
  },
});
