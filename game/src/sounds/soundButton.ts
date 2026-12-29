/**
 * A "Click for sound" button, shown while the browser is blocking sound. Only
 * for development: the exhibit's browser never blocks it (ops/src/browser.ts),
 * and nothing like this belongs on the wall.
 */
import type { WebAudioPlayer } from "./player.ts";

const CHECK_EVERY_MS = 250;

export function showSoundButton(player: WebAudioPlayer): void {
  const button = document.createElement("button");
  button.textContent = "🔇 Click for sound";
  button.style.cssText =
    "position:fixed;top:16px;right:16px;z-index:10;padding:12px 20px;cursor:pointer;" +
    "font:700 18px sans-serif;color:#fff;background:#c62828;border:0;border-radius:8px";
  button.addEventListener("click", () => player.wake());
  document.body.append(button);
  setInterval(() => (button.hidden = !player.blocked), CHECK_EVERY_MS);
}
