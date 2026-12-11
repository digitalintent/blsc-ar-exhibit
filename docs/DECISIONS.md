# Decisions

Choices that aren't obvious from the code or `SPEC.md`, and why we made them. Newest first. Each entry gives the date, the decision, the reason and the issue or PR it came from. If a decision is reversed, add a new entry rather than editing the old one.

## 2026-12-10: Mouse and touch stand-in input (#9)

**It runs with `pnpm dev:mouse`, not alongside vision.** Two sources sending `detections` at once would interleave, and the game would see people flicker between the two lists. So `pnpm dev:mouse` starts the server, game and panel with the mouse page instead of vision.

**It sends 30 times a second, even when nobody is placed.** Real vision sends a message for every frame, including empty ones, and the game treats silence as a lost camera. Sending only on changes would look like a broken camera.

**Right-click removes a person, and Ctrl-click counts as a right-click.** Right-click is the most familiar "remove". Ctrl-click is how a Mac with a one-button trackpad right-clicks. Double-click was ruled out because its first click would already place or pick up a person.

**Fingers are people only while they touch; the mouse places people who stay.** Each finger on a touchscreen is a person that follows the finger and leaves when it lifts, so several people can play at once on a tablet. A finger can still drag a person placed with the mouse, and that person stays.

**Hit testing is in frame pixels.** Normalized x and y stretch differently on a 16:9 image, so distances are measured in 1280×720 pixels to make the clickable area round.

**No floor area is drawn.** Where the floor sits in the camera image is calibration, which the game owns. The page only shows the plain camera image, like vision would see it.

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
