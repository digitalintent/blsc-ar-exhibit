# Decisions

Choices that aren't obvious from the code or `SPEC.md`, and why we made them. Newest first. Each entry gives the date, the decision, the reason and the issue or PR it came from. If a decision is reversed, add a new entry rather than editing the old one.

## 2026-12-10: States of matter mode (#13)

**How close the group is = the median distance from each person to their nearest neighbour, in metres.** It works for any number of people, and the median ignores one person standing off on their own. It's eased with a 0.3 s time constant so detection jitter doesn't show.

**Solid below 0.6 m, gas above 1.5 m, liquid in between, with 5 cm of hysteresis either side.** 0.6 m is about arm's length, so a huddle is a solid. To change state, the gap has to go 5 cm past a line, so a group standing right on a line doesn't flicker.

**On a crowded floor the gas line comes closer.** Ten people can't stand 1.5 m apart on a 4 × 3 m floor. So the gas line is at most 0.8 of the gap people would have if they spread evenly over the floor (the square root of the floor area per person). It never comes closer than 0.3 m above the solid line, so there's always room to be a liquid. The solid line stays fixed because huddling doesn't need room. As a result, 50 people packed onto a 4 × 3 m floor are a solid, whatever they do.

**0 people: a calm, dim gas drifting slowly, with "Step onto the floor to begin". 1 person: a gas, with "Bring a friend!".** One particle on its own has nothing to be near, so it can only be a gas, and that's also a nudge to play together. A change between nobody, one person and a group only counts once it has lasted 0.5 s. While a group briefly drops below two people (a detection blink), the last measured gap and group size are kept, so the state doesn't jump.

**Players are the heat and the attractors.** Gas particles speed up near players. In a liquid, each particle flows in a swirling pool around its nearest player. In a solid, the particles lock into one honeycomb lattice around the middle of the group and vibrate there. When the group freezes, each lattice place goes to the nearest free particle so they don't criss-cross the floor.

**300 particles, all physics in `mode.ts`.** The particle simulation is cheap (no particle-to-particle forces) and takes an injectable random source, so tests are repeatable. The scene only draws circles with Phaser Graphics and two text objects.

## 2026-12-10: Mouse and touch stand-in input (#9)

**It runs with `pnpm dev:mouse`, not alongside vision.** Two sources sending `detections` at once would interleave, and the game would see people flicker between the two lists. So `pnpm dev:mouse` starts the server, game and panel with the mouse page instead of vision.

**It sends 30 times a second, even when nobody is placed.** Real vision sends a message for every frame, including empty ones, and the game treats silence as a lost camera. Sending only on changes would look like a broken camera.

**Right-click removes a person, and Ctrl-click counts as a right-click.** Right-click is the most familiar "remove". Ctrl-click is how a Mac with a one-button trackpad right-clicks. Double-click was ruled out because its first click would already place or pick up a person.

**Fingers are people only while they touch; the mouse places people who stay.** Each finger on a touchscreen is a person that follows the finger and leaves when it lifts, so several people can play at once on a tablet. A finger can still drag a person placed with the mouse, and that person stays.

**Hit testing is in frame pixels.** Normalized x and y stretch differently on a 16:9 image, so distances are measured in 1280×720 pixels to make the clickable area round.

**No floor area is drawn.** Where the floor sits in the camera image is calibration, which the game owns. The page only shows the plain camera image, like vision would see it.

## 2026-12-10: Vision foundations (#7)

**The `dark_blobs` reference detector stays selectable, not test-only.** It marks pixels darker than a fixed level and reports blob centres. It's too easily fooled for real use (shadows, dark floors, dark tape), but it's a useful contrast to background subtraction in the how-it-works lesson, and it lets vision run on a clip before #10 lands. It's the default detector for frame sources until background subtraction (#10) replaces it. Its threshold and minimum blob size are constants in its file, not exhibit settings, because staff shouldn't need to tune it.

**The simulated source is not a frame source.** It makes up detections directly (no frames, no detector), exactly as before, so `pnpm dev` shows dots without a camera or clip. Vision handles it as a separate branch in `VisionApp`. Its status keeps reporting `detector: "simulated"`, and `set_detector` is ignored (logged) while it runs. Rendering simulated people into frames and running a real detector on them would be neater in theory, but would change what `pnpm dev` shows and couple it to detector quality.

**Vision keeps one instance of every registered detector.** Switching back to a detector finds it as it was, so a background detector won't lose what it learned. Detectors receive exhibit settings in their constructor and through `apply_settings` whenever the server sends new ones, and read them from `self.settings`.

**Registering a detector is an import and a list entry in `vision/detectors/__init__.py`.** We chose an explicit list over automatic discovery (scanning the folder or a decorator) because students can see every detector in one place.

**A source that can't deliver frames is reported, not raised.** `read()` returns None and `problem` holds a plain-words reason, which status sends with `ok: false`. The reason is logged once, not on every frame. A detector that throws is handled the same way.

**Video file sources loop by reopening the file** rather than seeking to frame 0, because seeking isn't reliable for every codec. Playback speed follows vision's `--rate`, not the clip's own frame rate.

**Frames are read on the asyncio event loop.** File reads are quick enough at 30 frames per second. A real camera (#11) blocks while waiting for the next frame, so it may need to run in a thread.

**Tests write synthetic clips to pytest's temporary folder** to exercise the video file source. They are drawings made in code, not camera footage, and pytest deletes them. Vision itself never writes frames (PR-2).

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
