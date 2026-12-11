# Decisions

Choices that aren't obvious from the code or `SPEC.md`, and why we made them. Newest first. Each entry gives the date, the decision, the reason and the issue or PR it came from. If a decision is reversed, add a new entry rather than editing the old one.

## 2026-12-10: Game foundations (#8)

**Floor positions are in metres, origin at the top left tape corner, x right, y down.** Modes work in metres, so a mode's sizes and distances mean the same thing whatever the floor size or projector resolution. Without calibration, the whole camera image maps to the floor, so development with simulated people, the mouse or a webcam works with no setup.

**Calibration uses Heckbert's closed-form square-to-quad transform, inverted and scaled to the floor size,** rather than a general 8 × 8 linear solve. It is short, exact for four points, and easy to explain. Corners that can't make a floor (repeated, three in a line, crossed over, or covering under 0.1% of the image) are refused with a reason, and the game keeps its previous calibration. The game's status then shows `ok: false` with that reason, so staff see it on the panel.

**People up to 0.3 m outside the tape still count, moved onto the nearest edge; anyone further out is dropped.** A person standing on the tape has their middle slightly outside it, and calibration is never perfect. Modes can rely on every position being on the floor.

**Smoothing is exponential easing towards the latest detection (time constant 0.08 s), with nearest-neighbour pairing between messages.** Each detection is paired with the closest marker from the previous message if within 1 m, closest pairs first. This only decides which dot glides where. It is not player identity (G-3): markers can swap when people cross, and modes never see marker ids. Markers that miss one message are kept for 0.3 s so a detector blink doesn't flicker the dot. We chose easing over interpolating between the last two messages because it needs no delay buffer and copes with gaps and rate changes (C-5) without special cases. The cost is a slight lag, about a tenth of a second.

**A mode is a folder with `mode.ts` (info and Phaser-free logic) and `scene.ts` (the Phaser scene),** found with Vite's `import.meta.glob`. Splitting the two keeps mode rules testable in Node without loading Phaser, which needs a browser. A mode whose `info` is incomplete or whose id doesn't match its folder is skipped with a warning rather than stopping the game.

**The floor is drawn as large as fits on the screen, centred, without stretching.** One metre is the same number of pixels across and down. Lining the projection up with the tape is left to the projector's zoom and keystone controls.

**`set_mode` for the mode already running does nothing; `reset_mode` restarts it.** That way an accidental double tap on the panel doesn't wipe a game in progress.

**The game connects to the server only after Phaser has started,** so `set_mode` and `set_calibration` (which the server sends on connect) never arrive before the mode scenes exist.

## 2026-12-10: Contract gaps for the MVP (#6)

**Settings are one set of values, with defaults in `contract/`.** Staff-changeable settings (live image, attract timeout, floor size, tape colour, explain rate, background thresholds) are defined once in `contract/schemas/common.schema.json`. Defaults live in `contract/defaults/settings.json`, where both the Python and TypeScript sides read them and test that they are valid. The server stores only what staff have changed. Any stored setting that stops being valid falls back to its default instead of stopping the exhibit.

**`update_settings` replaces whole top-level settings.** Sending `floor` replaces both width and height. This keeps the merge rule trivial and every stored value complete.

**Changing settings requires the panel password, not just viewing camera images.** SPEC.md P-6 only requires a password for screens showing the camera image. But the live image setting controls whether a raw camera image can be projected on the wall, so letting anyone on the staff network change it would undo the protection. For simplicity, all settings are behind the password.

**Default live image setting is `mask`.** This is the most privacy-protective option that still shows something on the how-it-works view: the detector's mask, with no picture of people. It's a placeholder until BLSC decides (PR-4, #21).

**Default tape colour `#0050ff` (blue) and floor size 4 × 3 m are placeholders** until the site is measured and the tape bought (#19).

**No password configured means nobody can log in.** A missing `PANEL_PASSWORD` fails closed: the panel works, but camera images and settings stay locked. The server says so at startup.

**The password travels as plain text over the WebSocket.** The server only listens on the staff network (S-5) and the panel has no other secrets, so TLS isn't worth the setup cost for the MVP. Revisit if the exhibit ever runs on a shared network.

**The server replies with `error` when it rejects a message.** Previously, invalid messages were only logged on the server. Now the sender is told why, so problems show up in the browser console and the vision logs while developing.

**The error message schema is titled `error_message`,** so the generated TypeScript type is `ErrorMessage` and doesn't shadow JavaScript's built-in `Error`.
