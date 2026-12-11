# Decisions

Choices that aren't obvious from the code or `SPEC.md`, and why we made them. Newest first. Each entry gives the date, the decision, the reason and the issue or PR it came from. If a decision is reversed, add a new entry rather than editing the old one.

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
