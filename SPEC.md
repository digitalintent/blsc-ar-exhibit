# BIG Little AR Arcade: Requirements Specification

The official name is "BIG Little AR Arcade", with "BIG" in capitals. BLSC has approved it for the MVP. The repository and code still say "floor game". Status: draft v0.3, December 2026.
Owner: Digital Intent Learning Society. Partner and host site: Big Little Science Centre (BLSC), Kamloops.

## 1. Purpose

A projected group game for BLSC. A ceiling camera looks straight down at a marked area of floor, software works out where the people on that floor are, and the wall projector shows the play area from above with each person as a token. Visitors play by moving around the floor.

The exhibit has two goals, and both are requirements:

1. **Play.** Be fun enough that visitors of a wide age range choose to play without staff help.
2. **Explain.** Show visitors how a computer "sees". The system must be able to show what the computer detects and must support comparing different detection approaches. One example is a rule-based method against a trained machine learning model on the same game.

Digital Intent builds the exhibit and donates it in kind. The code is public.

## 2. Scope

In scope: the floor game (camera, vision processing, server, game, shell, operator panel, camera view).

Out of scope: the chemistry station and other camera layouts. The architecture must not prevent them (see section 9).

Requirements are tagged **MVP** (needed for the first working prototype in front of visitors) or **Later**. Key words MUST, SHOULD and MAY are used as in RFC 2119.

## 3. Fixed and flexible areas

**Fixed.** Architecture, component boundaries, languages, the message contract mechanism, privacy rules on data handling, and reliability behaviour. Changes need a spec update.

**Flexible.** Everything visitors see or read: mode visuals, the contents and look of the camera view, whether the live camera image appears on screen, operator panel layout, and signage wording. These will change after BLSC feedback. Build working versions with minimal effort and keep them easy to change. Do not over-invest in presentation before feedback.

## 4. Physical environment

Known:

- Camera mounted on a very tall ceiling, pointing straight down. The mount is hard to reach and is expected to be touched once at install.
- Long cable run from camera to workstation (active USB or USB-over-Ethernet extender).
- Play area marked with tape at corners and edges, in a colour that contrasts with the floor.
- No natural light, steady artificial lighting, bright light-tile floor.
- Output to BLSC's existing wall projector.
- Workstation on BLSC's staff network, not guest Wi-Fi.
- Hardware should be modest. An older machine may be used.

Unknown (see section 11): ceiling height, play area size and shape, workstation model and OS, camera model.

## 5. Architecture

Four components, each a separate process or page:

| Component | Language / runtime | Role |
|---|---|---|
| Vision | Python, OpenCV | Reads camera frames, runs a detector, reports detections in camera terms. Holds no game knowledge. |
| Server | Node.js (TypeScript) | Central message hub. Serves the web pages, relays messages between components, stores configuration. |
| Game | TypeScript, Phaser, in a fullscreen browser page | Calibration, floor mapping, game loop, rules, modes, rendering. |
| Operator panel | TypeScript, browser page | Staff controls, opened from any device on the staff network. |

Data flow: camera → vision → server → game → projector. Operator panel ↔ server ↔ game and vision.

Principles:

- Vision does not have opinions. It reports what the detector found, in normalized image coordinates. It does not know about the floor, the game or the camera's mounting angle.
- The game owns interpretation: calibration, the mapping from image to floor, and all rules.
- The server holds no game logic.
- The game page has two layers. The **shell** owns everything around a game: attract, tutorial, lobby, intro, wrap-up, the host character and the side strips. A **mode** owns one game's rules and the drawing on the floor area. Modes do not know about the shell's states, P1 or the leaderboard. Section 7.9 has the requirements and `docs/shell-design.md` has the look.
- Every input source (live camera, recorded clip, webcam, mouse, simulated players) produces the same messages, so the game cannot tell them apart.

## 6. Message contract

### C-1 Transport (MVP)
JSON messages over WebSocket. The server hosts the WebSocket endpoint. Vision, game and operator panel connect to it as clients and reconnect automatically after disconnects. Ports are configurable.

### C-2 Versioning (MVP)
Every message carries `"v"` (contract version, integer) and `"type"`. Changes within a version are additive only. A breaking change increments `v` and updates this section and the contract tests.

### C-2a Schemas are the source of truth (MVP)
Every message type is defined as a JSON Schema in the `contract/` folder, together with example messages that must pass and must fail validation. The Python and TypeScript sides both validate against these same schemas and examples. The examples in this section are illustrative. Where they differ from `contract/`, `contract/` wins and this section must be corrected.

### C-3 Detections message, vision → game (MVP)

```json
{
  "v": 0,
  "type": "detections",
  "t": 1733870000.123,
  "detector": "background",
  "frame": [1280, 720],
  "detections": [
    { "kind": "person", "x": 0.41, "y": 0.66, "confidence": null }
  ]
}
```

- `t`: capture time, seconds since epoch.
- `detector`: name of the active detector.
- `frame`: source image width and height in pixels.
- `x`, `y`: position in the source image, normalized 0–1, origin top left.
- `kind`: what was detected. `person` for MVP. Reserved for later: `marker`, `hand`, `keypoint`.
- `confidence`: 0–1 for probabilistic detectors, `null` for rule-based ones.
- Detections MAY carry additional optional fields (for example `size`, `id`, `angle`). Consumers MUST ignore fields they do not recognise.
- Detections have no stable identity between messages. Consumers MUST NOT rely on one.

### C-4 Control messages (MVP)
At minimum: set active mode, reset or restart current mode, set active detector, request calibration corners, corners result, toggle camera view, camera preview on a panel (P-14), component status / heartbeat, go to the lobby, end the current game (P-9), close the exhibit (P-12), operator panel login (P-6), exhibit settings (C-4b) and error replies from the server. Exact shapes are defined as JSON Schemas in `contract/` (C-2a).

### C-4b Settings (MVP)
Settings that staff can change from the operator panel are one set of values defined in `contract/`, with defaults in `contract/defaults/settings.json`. At minimum: the live camera image setting (PR-4), the floor size in metres (G-1), the floor rotation (G-1), the tape colour (V-7), the explain frame rate (C-4a), which part of a person is tracked (V-4), the camera (V-1), the locked mode (SH-10), whether the tutorial runs (SH-3), whether visitors choose by standing in circles (SH-4), the sound and its volume (SH-19a) and the background detector thresholds (V-4).

- The server stores settings (S-3). It sends all of them to each component when it connects, and to every component after any change.
- Only operator panel clients that have passed the password check (P-6) may change settings.
- Components use the defaults until the server sends settings.

### C-4a Explain frames, vision → game (MVP)
The camera view (G-9) needs the image from a detector's `explain()` method, and so does the How it works tour (SH-17). Vision sends it as an `explain_frame` message:

```json
{
  "v": 0,
  "type": "explain_frame",
  "t": 1733870000.123,
  "detector": "background",
  "frame": [320, 180],
  "format": "jpeg",
  "image": "<base64-encoded JPEG>"
}
```

- Vision sends explain frames only while something shows them: the camera view is on, or the game reports in `status` that it needs them (`explain_frames_wanted`), as it does during How it works. The server combines the two and tells vision with `set_explain_view`. Only a game page on the exhibit computer can ask, and when it goes away the request ends.
- They are downscaled and sent at a low, configurable rate (default 5 per second) to keep load down on modest hardware.
- The live-image setting (PR-4: raw, blurred, mask only, or not shown) is applied by vision **before** the image is encoded, so a raw frame never reaches the game or the wall unless that setting allows it. The staff preview (P-14) is the one exception: a separate `preview_frame` message that is always the real picture.
- The server relays explain frames only to the game page on the exhibit computer, and preview frames only to operator panels that have passed the password check (P-6) and are previewing (P-14). It never writes them to disk (PR-2).
- The server remembers whether the camera view is on and tells the game when it connects. It tells vision whether pictures are needed. So either can restart while it's on. After a server restart it is off.

### C-5 Rate (MVP)
Vision sends detections at the camera's processing rate. The game MUST tolerate rates from 5 to 60 messages per second, and gaps.

## 7. Requirements

### 7.1 Vision

- **V-1 (MVP)** Capture frames from a USB camera selected by configuration (device index or name, resolution). Staff can change the camera while the exhibit runs (P-13). A chosen camera is found by its name, since numbers change when cameras are plugged in or out. If it isn't plugged in, vision says so and keeps looking, and never uses another one instead. Choosing the camera already in use changes nothing and doesn't interrupt the game.
- **V-2 (MVP)** Lock exposure, focus and white balance in software where the camera driver allows it. Report through status when it does not.
- **V-3 (MVP)** Detectors implement one common interface: a name, a `detect(frame)` method returning detections, and an `explain(frame, detections)` method returning an image that shows how that detector sees the scene.
- **V-4 (MVP)** Background subtraction detector: learns the empty floor, finds regions that differ, groups them into blobs, reports each blob as a `person` detection. A setting chooses which point of the blob is reported: its middle, for a camera looking straight down, or its lowest part (the feet), for a camera at an angle. Thresholds and minimum blob size are configurable.
- **V-5 (MVP)** Re-learn the background on command (for example after lighting changes or objects are left on the floor). While a detector is learning, vision sends no `detections`: an empty list means nobody is there, which it can't know yet. Status says the camera is starting (`camera_starting`).
- **V-6 (MVP)** Switch the active detector at runtime on command, without restarting the game.
- **V-7 (MVP)** Find the four tape corners in the current frame on request and return them in normalized image coordinates. If four patches of tape are seen but some are small or unclear, return a best guess with a warning for staff to check. If all four can't be found, say why. In both cases report the tape that was seen, so staff can tell which corner needs fixing. Tape colour is configurable.
- **V-8 (MVP)** Accept a recorded video file as the frame source in place of a camera, for development and tests.
- **V-9 (Later)** ML person detector behind the same interface, able to run on CPU. Reports `confidence`.
- **V-10 (Later)** Additional detectors (fiducial markers, hands, pose) behind the same interface.

### 7.2 Server

- **S-1 (MVP)** Serve the game page and the operator panel page over HTTP on the local network.
- **S-2 (MVP)** Relay detection messages from vision to the game, and control messages between the operator panel, game and vision.
- **S-3 (MVP)** Store configuration and calibration on disk so they survive restarts.
- **S-4 (MVP)** Report the connection status of each component to the operator panel.
- **S-5 (MVP)** Bind to the local network only. Nothing is exposed to the internet.

### 7.3 Game

- **G-1 (MVP)** Calibration: compute a perspective transform from the four tape corners (image coordinates) to the floor rectangle, and apply it to every detection. The floor's aspect ratio is configurable so positions are not stretched. The floor can be turned in quarter turns so the projection matches the floor as players see it, however the camera is mounted.
- **G-2 (MVP)** Mode system: each mode is a self-contained unit (a Phaser scene) with metadata (name, category: cooperative, competitive, game or puzzle; short description; and the shell metadata in SH-6). Adding a mode requires no changes to other modes, vision or the server.
- **G-3 (MVP)** Modes MUST work without knowing who is who. Players may merge, split, appear and disappear at any time. Group and cooperative mechanics are preferred. The shell follows one person for a short time to give them the red ring (SH-5). It must tolerate losing them, and it never passes this to modes.
- **G-4 (MVP)** At least two playable modes. Candidate ideas: constellation (everyone on targets at once), states of matter (spread out is gas, cluster is solid), paint the floor before time runs out, magnets (particles streaming between players). Constellation, Star hop and States of matter are built. Changes they need are in section 7.10.
- **G-5 (MVP)** Attract mode when nobody is on the floor (SH-2). When people step on, the shell moves on as described in SH-2.
- **G-6 (MVP)** Handle zero to many players (target at least 10 at once) without errors.
- **G-7 (MVP)** If vision disconnects, keep running and recover on reconnect without staff action. The shell shows the camera-lost state (SH-11).
- **G-8 (MVP)** Render smoothly on modest hardware. Target 60 fps for rendering, independent of detection rate (interpolate or smooth positions).
- **G-9 (MVP)** Camera view that staff can toggle, shown beside the games. It is separate from the How it works tour that visitors can choose (SH-17). It shows what the active detector sees, using that detector's `explain` output and the detections drawn on the game. Content and look are flexible (section 3).
- **G-10 (Later)** Detector comparison: run the same mode with different detectors so visitors can see where they disagree.

### 7.4 Operator panel

- **P-1 (MVP)** Works on a phone browser on the staff network.
- **P-2 (MVP)** Switch mode, reset or restart the current mode, toggle the camera view on the wall.
- **P-3 (MVP)** Switch the active detector and trigger a background re-learn.
- **P-4 (MVP)** Recalibrate: trigger automatic corner detection, show the result and accept or reject it. If it fails or is a best guess, show the tape that was seen on the camera picture.
- **P-5 (MVP)** Show component status (vision, game, camera connected, current detector, detection rate).
- **P-6 (MVP)** The whole operator panel is behind the staff password. Until a panel has logged in, the server sends it nothing and refuses every command from it, and the page shows only the login. Without a password set on the server, nobody can use the panel. Camera images need no password on the game screen on the exhibit computer (the projector). The server sends camera images to a game page only if it runs on that computer: not to other devices, or to pages from other websites.
- **P-9 (MVP)** Shell controls: lock the exhibit to one mode or unlock it (SH-10), end the current game, go to the lobby, turn the tutorial on or off, and show which state the shell is in.
- **P-10 (MVP)** Two views in one page. **Today**, the default, is for any staff member: what is showing now in plain words, start, restart or end a game, go to the lobby, lock to one game, mute the sound or change its volume (SH-19a), and the camera view. **Setup** is for whoever installs the exhibit, and holds: the camera (P-13), camera picture and corners, floor size and rotation, finding people, tape colour, the picture shown and its rate, the tutorial and floor choosing switches, and starting Dots to check that markers line up with people. Dots is not listed among the games. Problems are visible in both views. The views are layout only: both are behind the password (P-6).
- **P-12 (MVP)** Close the exhibit: Today has a button that closes everything, camera included, after a second click to confirm. Staff can also close it from the exhibit computer if the panel can't be reached (R-7).
- **P-13 (MVP)** Choose the camera from a list of the ones plugged in, by name, on the panel's Setup view and in the Windows installer. Both set the same setting. A new installation asks for a choice; an update keeps the current camera unless another is picked.
- **P-14 (MVP)** Preview the camera in Setup, on that panel only (`set_preview`). It is separate from the camera view on the wall (G-9): neither switches the other, and it works without the game running. It ends when staff stop it, leave Setup or log out, or the panel disconnects. It always shows the real camera picture, whatever visitors see (PR-4), because staff need it to line up the camera and the tape. It goes to no other panel, and never to the game.
- **P-11 (MVP)** Today turns the health of the server, game, vision and camera into plain advice on what to do.
- A button is offered only when it would do something: restart during a game's intro or while playing, end while playing. A game counts as showing only then, so choosing the last game played from the lobby starts it again.
- **P-7 (Later)** Live view: low-frame-rate snapshots of the game screen and the camera view.
- **P-8 (Later)** Manual calibration fallback: staff tap the four corners on a camera snapshot.

### 7.5 Privacy

- **PR-1 (MVP)** All video is processed on the workstation. No frame or video is sent off the machine.
- **PR-2 (MVP)** No frame is written to disk in normal operation. Frames exist in memory only for as long as processing needs them.
- **PR-3 (MVP)** Video recording for tuning is a separate, explicit developer tool. It is never active in normal operation and is only used on staff-only footage with consent. No children in recordings.
- **PR-4 (MVP)** How the live camera image appears in the camera view (raw, blurred, mask only, or not shown) is a configuration setting. It covers what visitors see, not the staff preview (P-14). The default is decided with BLSC and matched by the signage.
- **PR-5 (MVP)** Signage explains in plain language that video goes into the computer, is processed there to run the game, and is not stored or sent anywhere.

### 7.6 Reliability and operations

- **R-1 (MVP)** Staff start the exhibit by hand, with one double-click, and it opens the game fullscreen on the projector output (browser kiosk mode). It does not start with the computer, which BLSC also uses for other things.
- **R-2 (MVP)** Each component restarts automatically after a crash, independently of the others. That includes failures that leave a process running: the kiosk browser is restarted if the game page goes missing, and vision exits to be restarted if the camera driver stops answering. If another copy already uses the port, the exhibit doesn't start and says why. A kiosk browser left open by an earlier run is closed before a new one opens, and when the exhibit closes.
- **R-7 (MVP)** Only one copy of the exhibit runs at a time: starting it again while it runs does nothing. It can be closed from the workstation without the panel or the server.
- **R-3 (MVP)** Runs unattended through a full opening day without staff intervention.
- **R-4 (Later)** Passes a multi-day unattended run before handover to BLSC.
- **R-5 (MVP)** Each component writes rotating text logs (no images). Logs are enough to diagnose a crash after the fact.
- **R-6 (MVP)** Setup and recovery steps are documented for non-developer staff.

### 7.7 Development and testing

- **D-1 (MVP)** Development without a ceiling camera: stand-in sources for mouse or touch, simulated players (bots), laptop webcam and recorded clip, all producing contract messages.
- **D-2 (MVP)** Automated tests for: contract message validation on both the Python and TypeScript sides; calibration math; each detector against recorded or synthetic frames with known expected output; mode logic driven by simulated players. Unit tests use synthetic frames generated in code, so the repository contains no camera footage. Recorded clips for integration testing (staff-only footage, PR-3) are kept outside git.
- **D-3 (MVP)** Tests and linting run in CI on every pull request.
- **D-4 (MVP)** Runs for development on Windows, macOS and Linux.
- **D-5 (MVP)** Documentation for adding a new mode and for adding a new detector.

### 7.8 Open source and credit

- **O-1 (MVP)** Public repository in the Digital Intent GitHub organization.
- **O-2 (MVP)** Signage includes a Digital Intent credit, a plain explanation of how the exhibit works, the privacy note and a QR code linking to the repository. Wording and design are flexible.
- **O-3 (MVP)** Code is licensed under the Apache License 2.0. The `NOTICE` file credits the Digital Intent Learning Society and must travel with any redistribution. The BLSC and Digital Intent logos are not covered by the code licence. They belong to their organizations, as `NOTICE` and `game/src/assets/ASSETS-LICENSE.md` say. Non-code content such as signage and explainer text MAY later be licensed CC BY 4.0.

### 7.9 Shell

The shell is the layer of the game page that visitors meet before, between and after games. Its look, timings and screen images are in [`docs/shell-design.md`](docs/shell-design.md). That document is flexible (section 3). The behaviour below is not.

- **SH-1 (MVP)** The shell is always in exactly one state: `attract`, `tutorial`, `lobby`, `intro`, `playing`, `wrap_up` or `camera_lost`. The state logic is a plain class with no Phaser, tested with fake time and simulated people, like `game/src/attract.ts`. A mode's scene runs only during `playing`.
- **SH-2 (MVP)** Transitions:

| From | When | To |
|---|---|---|
| `attract` | Someone has been on the floor for 0.5 s | `tutorial`, or the next step if the tutorial is off |
| `tutorial` | Circle completed, skipped or timed out | `lobby`, or `intro` for the locked mode |
| `lobby` | A game is chosen | `intro` |
| `lobby` | Nobody has chosen within the lobby timeout | `intro` for the next game in lobby order |
| `intro` | Its time is up | `playing` |
| `playing` | The mode reports it has finished, everyone has left (SH-8), or staff end it | `wrap_up` |
| `wrap_up` | Its time is up | `lobby`, or `intro` for the locked mode. `attract` if the floor is empty |
| `playing`, How it works (SH-17) | It finishes, or everyone has left | The same, with no `wrap_up` |
| `tutorial`, `lobby`, `intro` | The floor has been empty for 5 s | `attract` |
| any | Detections have stopped (G-7) | `camera_lost` |
| any | Staff choose a mode | `intro` for that mode |

After staff start a mode or open the lobby on an empty floor, people get 30 s to step on before the floor counts as empty.

- **SH-3 (MVP)** Tutorial. It runs for each new group, meaning whenever people arrive after `attract`. It teaches two things: your marker follows you, and standing in a circle until it fills selects it. Anyone can complete it or skip it for the group. It never blocks: it moves on by itself after a timeout. It uses what `dots` does today, and `dots` stays in the repository as the template mode, hidden from the lobby. Staff can turn the tutorial off.
- **SH-4 (MVP)** Dwell. Every choice on the floor is made by standing in a circle until its ring fills. If the person is missed for a moment, the ring drains back instead of resetting. One component handles this for the tutorial and lobby. Circles must not overlap, and there must be room to stand without touching one. Only people inside the tape count, so someone watching from the edge can't choose. Staff can turn all choosing off (`floor_choices`) if it misbehaves. Then the circles and the ring are gone, the tutorial moves on by itself, and the lobby shows the next game and starts it.
- **SH-5 (MVP)** P1. In the lobby a red ring waits at a marked spot. The first person to stand on the spot wears it, and only the wearer can choose a game. The ring follows the nearest person to its last position, using positions only. If nobody is near that position for 2 s, it returns to its spot. The ring exists only in the lobby. Each visit to the lobby starts with the ring on its spot.
- **SH-6 (MVP)** Lobby. It shows every mode that has not opted out, with a picture, a name and the fewest people it needs. A mode that needs more people than are on the floor cannot be chosen. The lobby must not assume a fixed number of modes. If they do not all fit on the floor, the circles get a little smaller, then two more go beside the ring's spot, and then it shows as many as fit. How it works comes after the games.
- **SH-6a (Later)** Lobby paging, so visitors can move through more modes than fit at once.
- **SH-7 (MVP)** Side strips. During `intro` and `playing` the shell keeps a strip on each side of the floor area, at least 12.5% of the screen width each, and the floor is fitted between them. Instructions, timer, score, round and the host go in the strips, so the floor area stays clear for the game. Modes give the shell this information as data and the shell draws it. A mode may still draw words on the floor area when they belong to the game, such as a constellation's name. While the camera view (G-9) is on, the right strip is wide enough for its picture, so it never covers the game.
- **SH-8 (MVP)** Leaving ends the game. Visitors end a game by walking off the floor. After 3 s with nobody there, the game pauses and a 10 s countdown shows over it. If anyone steps back on, the game carries on where it was. Otherwise it ends, and its wrap-up is shown to the end.
- **SH-9 (MVP)** Wrap-up and today's best. The host announces the result and the shell shows the best scores of the day for that mode.
  - The shell gives each group a random team name from a list of science and technology words, new for each game. Nobody enters or edits names, visitors or staff.
  - Each entry holds a team name, a score, a mode and a date. Nothing else is stored.
  - The board starts empty each day. It is kept in the game page's own browser storage so it survives a reload, and the exhibit must work normally if that storage is empty or unavailable.
  - A group that leaves mid-game still gets its score saved and its wrap-up shown (SH-8).
  - A game with rounds shows how each one went: what it was, and whether the group made it.
- **SH-10 (MVP)** Staff lock. A `locked_mode` setting holds a mode id or null. When set, the lobby and red ring are off, and the exhibit runs only that mode. When null, players choose. Switching mode from the panel without locking starts that mode once, and the lobby follows it.
- **SH-11 (MVP)** Camera lost. The shell pauses the game, including its timers, and the host says it can't see the floor. If detections return within 30 s and people are still there, the game carries on. Otherwise the shell goes to `attract` when the camera returns, and no score is saved.
- **SH-12 (MVP)** Joining and leaving during `playing` needs no shell reaction, unless everyone leaves (SH-8). Modes adjust to the people they see (G-3).
- **SH-13 (MVP)** After a page reload the shell starts in `attract`. If people are on the floor it goes to the lobby without the tutorial, or to the locked mode.
- **SH-14 (MVP)** Children as young as 4 can play with a parent. Every instruction is shown by a picture or animation that makes sense without reading. Words support it, for the parent to read aloud. Timers and counts have a visual form as well as a number.
- **SH-15 (MVP)** Host character. A character speaks in short speech bubbles in every state. Its artwork and every line it says live in one place, so BLSC can change the animal, its name or the wording without touching other code.
- **SH-15a (MVP)** Logos and credit. The attract state shows the full BLSC logo and "Built by" with the Digital Intent Learning Society logo. The BLSC microscope mark shows in a side strip during `intro` and `playing`. Logos are drawn as supplied: not recoloured, stretched or animated.
- **SH-16 (Later)** Sound or a recorded voice for the host's lines.
- **SH-17 (MVP)** How it works. A guided tour that visitors choose in the lobby like a game, and staff can start like one. It follows a picture from the camera to the computer to the projector, one idea on screen at a time.
  - It must make sense to a 10 to 13 year old, or a parent, with no staff there. Every slide gives something to look for or try. Slides move on by themselves, each after the same time, and a row of marks shows how far along the tour is.
  - It fills the whole screen, without side strips: heading on top, picture in the middle, two lines of words below. It has no score. When it finishes, visitors go straight back to the lobby. Leaving ends it (SH-8).
  - It says only what the active approach really does. Finding the corners and learning the empty floor are replays, because the real ones happen at setup.
  - It shows live silhouettes under the default live image setting, and follows that setting (PR-4). If there are no pictures, it draws a simple figure where each person is.
  - It works for one person. Staff's camera view (G-9) is hidden during it and comes back after.
- **SH-17a (Later)** How a machine learning detector differs, in the tour, once V-9 exists.
- **SH-18 (Later)** Player-adjustable options such as difficulty or number of rounds.
- **SH-19 (MVP)** Sound effects. Short sounds mark what visitors do and how a game is going. They only add to what's on the wall: everything must make sense with the sound off. There is no background music. The empty attract state, a lost camera, footsteps and staff actions are silent. A sound that follows something filling up, such as a circle, stops if that stops. A sound that won't load or play never stops the game.
- **SH-19a (MVP)** Staff can mute the sounds and set their volume from the panel. Both take effect at once, on sounds already playing too, and are remembered. Muting keeps the volume for later.

### 7.10 Changes the modes need

- **M-1 (MVP)** Every mode defines how it ends, what its score is, its fewest people and its one-line instruction. A mode may have no ending of its own and rely on people leaving (SH-8).
- **M-2 (MVP)** Constellation: move the count and the instruction into the side strips. Its score is the number of constellations completed. It ends after a time limit (3 minutes to start with, celebrations included), so the score is how many a group can finish in that time. A celebration in progress is shown to its end.
- **M-3 (MVP)** States of matter becomes a challenge. It names a target state ("Become a solid"), counts down, and gives more points the sooner the group reaches and holds it. The next target is always different from the state the group is in. It has a fixed number of rounds and then finishes. It needs at least 2 people. The targets must be reachable on the current floor size with the current number of people. The lines between solid, liquid and gas come closer together on a crowded floor, so that 8 people can be a gas on 2.2 × 1.8 m. Only when a floor is too packed for that is a gas not asked for. The clock waits while only 1 person is there, and the game ends if nobody joins them.
- **M-4 (MVP)** Star hop: a second constellation game, for one person or many. It shows a whole real constellation, or as many joined stars of it as fit the floor, up to 12, however many people there are. Standing on a star for a moment lights it, and it stays lit, so one child can light them all one at a time, in any order. When all are lit, the view zooms out to the whole constellation and its name, as in Constellation. Its score is the number of stars lit. It ends after 3 minutes, celebrations included, and a celebration in progress is shown to its end.

## 8. Non-functional summary

- Readable over clever. Students and volunteers should be able to follow the code.
- Low hardware requirements. Upgrades are possible, but none should be assumed.
- Unsupervised use is the default. Staff-led demos and class activities are supported but optional.

## 9. Future directions the architecture must not prevent

- ML-based detectors and side-by-side comparison with rule-based ones (V-9, G-10).
- Object tracking with printed markers, including the chemistry station: tracked vessels, identity and tilt, no electronics in props.
- Other camera placements (looking at a table, looking at a person) handled through calibration and interpretation in the game, with vision unchanged apart from new detectors.
- Multiple simultaneous detection kinds in one message stream.

## 10. Hardware

- Camera: modern USB webcam with a wide field of view. The model depends on ceiling height and play area size. Old Kinect units at BLSC are not used.
- Workstation: provided or arranged by BLSC if possible.
- Display: BLSC wall projector.
- Cabling: active USB or USB-over-Ethernet extender for the ceiling run.

## 11. Open questions

1. Ceiling height and play area size and shape (affects camera field of view and resolution).
2. Workstation model. (Resolved: it runs Windows.)
3. Camera model and mount position (truss or projector mount).
4. BLSC's position on showing the live camera image (PR-4).
5. ~~Licence for the repository.~~ Resolved: Apache-2.0 (O-3).
6. ~~Who maintains the exhibit after handover.~~ Resolved: Digital Intent builds and maintains it, and BLSC sends requests to Digital Intent.
7. Credit and signage terms with BLSC.
8. BLSC's approval of the host character (the name is approved for the MVP). The axolotl in the screen images is a placeholder.
9. Whether the red ring works with real visitors (SH-5). It needs a playtest.
10. ~~Whether today's best is fair for Constellation, which has no time limit.~~ Resolved: it has one (M-2).
11. Whether the exhibit can have sound (SH-16, SH-19).
12. Delay between moving and seeing it on the wall. The dwell and timer lengths depend on it.
13. ~~Whether staff or an instructor may change a team name on today's best.~~ Resolved: no, names are random (SH-9).

## 12. Glossary

- **Detector**: a swappable method for finding things in a camera frame.
- **Background subtraction**: a rule-based detector that compares each frame to a saved image of the empty floor.
- **Calibration**: the mapping from camera image coordinates to floor coordinates, computed from the tape corners.
- **Mode**: one game the floor can run.
- **Shell**: the layer of the game page around the modes (section 7.9).
- **Lobby**: the shell state where players pick a game.
- **Dwell**: choosing something by standing on it until it fills.
- **P1**: the player wearing the red ring in the lobby. A role, not an identity.
- **Host**: the character who speaks for the exhibit.
- **Attract mode**: what the wall shows when nobody is playing.
- **Camera view**: a small picture beside a game that shows what the computer detects. Staff switch it on and off.
- **How it works**: a guided tour of the exhibit that visitors choose in the lobby.
