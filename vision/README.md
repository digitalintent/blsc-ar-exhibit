# vision

Reads camera frames (or a recorded clip), runs the active detector, and sends `detections` messages to the server (`SPEC.md` 7.1). It also finds the play area's tape corners when staff ask.

**Boundary:** vision has no opinions. It reports positions in normalized image coordinates (0 to 1, origin top left). It knows nothing about the floor, the game or the camera's mounting angle.

**Privacy:** frames stay in memory only. Never write them to disk, send them off the machine, or log them (`SPEC.md` 7.5).

## How it fits together

| File | What it does |
|---|---|
| `src/vision/sources.py` | Frame sources. `FrameSource` is the interface; `VideoFileSource` plays a clip (V-8). |
| `src/vision/camera.py` | `CameraSource`: a USB camera or webcam (V-1), read on a background thread, with warm-up, reconnecting and the controls lock (V-2). Also `--list-cameras`. |
| `src/vision/corners.py` | Finds the four tape corners in a frame (V-7). |
| `src/vision/detectors/` | Detectors (V-3). `base.py` is the interface, `__init__.py` the list of registered detectors, one file per detector. |
| `src/vision/detectors/background.py` | Background subtraction (V-4), the default: learns the empty floor and reports what changed. |
| `src/vision/detectors/dark_blobs.py` | The simplest detector: dark patches on a bright floor. Easily fooled, kept as a contrast for the lesson. |
| `src/vision/explain.py` | Builds the how-it-works image (C-4a) and applies the live image setting (PR-4). |
| `src/vision/simulated.py` | Simulated people for development. Makes detections directly, with no frames. |
| `src/vision/synthetic.py` | Draws synthetic floor frames for tests (D-2). |
| `src/vision/app.py` | The main loop: source, then the active detector, then a `detections` message (and an `explain_frame` while the how-it-works view is on). |

To add a detector, write a `Detector` subclass in a new file in `src/vision/detectors/` and add it to `DETECTOR_CLASSES` in `detectors/__init__.py`. Its `explain()` returns a mask (non-zero where it saw something); vision turns that into the picture.

## Using a webcam

You can try real vision with a laptop's built-in webcam or any USB webcam. No ceiling camera needed.

1. **Check the camera is found.** From the repo root:

   ```sh
   pnpm vision --list-cameras
   ```

   It prints a line per camera number, e.g. `Camera 0: works, 1280x720 (DSHOW)`. A laptop's built-in webcam is usually camera 0. If nothing is found, see the permissions below.

2. **Start everything with the camera.** Set a panel password so you can log in.

   macOS and Linux:

   ```sh
   PANEL_PASSWORD=test pnpm dev:camera
   ```

   Windows (PowerShell):

   ```powershell
   $env:PANEL_PASSWORD = "test"; pnpm dev:camera
   ```

   `pnpm dev:camera` uses camera 0. For another one, run the four parts in separate terminals: `pnpm --filter @blsc/server dev`, `pnpm --filter @blsc/game dev`, `pnpm --filter @blsc/panel dev` and `pnpm vision --source camera --camera 1`.

3. **Point the camera at a floor or a tabletop and keep it still.** An external webcam is easiest to point down, like the ceiling camera. With a built-in webcam, tilt the screen towards the desk. Vision waits about 5 seconds while the camera adjusts itself ("warming up" in the panel's status), then spends a second learning the empty scene.

4. **Re-learn the empty floor** whenever the scene wasn't empty while it learned, or the camera moved: open the panel at <http://localhost:5174/panel/>, log in with `test`, clear the scene and press **Re-learn the empty floor**. Then move your hand or objects into view: the game at <http://localhost:5173> shows a dot for each.

5. **See what vision sees.** In the panel, turn **how-it-works** on, and set **Camera image in how-it-works** (the `live_image` setting) to `raw`. The panel then shows the camera picture, with what the detector marked tinted cyan and a ring on each detection. This is for development: the default, `mask`, shows only the marked shapes, with no picture of people. The setting is saved, so set it back to `mask` when you're done.

6. **Find corners.** Put tape at the four corners of a rectangle in view (blue painter's tape matches the default `tape_color`, `#0050ff`; otherwise set `tape_color` to your tape's colour) and press **Find corners** in the panel.

### Camera permissions

**macOS.** The app that runs `pnpm` (Terminal, iTerm, or VS Code for its built-in terminal) needs camera access. The first time, macOS asks: click **OK**. If you said no, or it never asked, vision can't open the camera: `--list-cameras` says `nothing found`, OpenCV prints lines like `OpenCV: not authorized to capture video`, and the panel shows "Could not open camera 0 … your terminal app needs camera access". To fix it, open **System Settings → Privacy & Security → Camera**, turn the switch on for your terminal app, then quit and reopen that app. An iPhone nearby may show up as an extra camera (Continuity Camera), so check the numbers with `--list-cameras`.

**Windows.** Open **Settings → Privacy & security → Camera** and turn on **Camera access** and **Let desktop apps access your camera**. Close other apps using the webcam (Teams, Zoom, the Camera app): a webcam usually works for one app at a time.

**Linux.** Your user needs to be in the `video` group to open `/dev/video*`.

## The camera source

`--source camera` reads a USB camera or webcam (`camera.py`). It uses DirectShow on Windows, AVFoundation on macOS and V4L2 on Linux, and asks for 1280 × 720 unless told otherwise (`--width`, `--height`). The camera may give another size; status and the log say what it actually gives.

- A background thread reads pictures as they arrive and keeps only the latest, so a slow camera never holds up vision.
- For the first 2 seconds after the camera opens, pictures are thrown away while it adjusts its exposure and colour, so the background detector doesn't learn a half-adjusted floor.
- If the camera is unplugged, status says `camera_connected: false` with the reason, and vision tries to open it again every 3 seconds. When it comes back it warms up again and the background detector re-learns the empty floor, since the view may have changed.

### Camera controls lock

After warm-up, vision tries to switch off automatic exposure, white balance and focus, so the picture doesn't drift when people walk in (V-2). For each control it switches to manual and checks the picture still looks the same. Many webcams jump to a stored setting when switched to manual (the picture goes dark or blue), so that control goes back to automatic. Status reports `camera_controls_locked: true` only if all three were locked; otherwise the message says which were left on automatic. Unlocked controls are a note, not a failure: the background detector copes with brightness changes. When vision stops, locked controls are switched back to automatic.

What we've seen:

| Camera and system | Exposure | White balance | Focus |
|---|---|---|---|
| Laptop webcam, Windows 11, DirectShow | Accepted, but the picture went dark, so left on automatic | Accepted, but the colour shifted, so left on automatic | Refused (fixed focus) |

Add a row when you try another camera. macOS (AVFoundation) usually refuses all three, so expect `camera_controls_locked: false` there.

## Finding the tape corners

When staff press **Find corners** (`request_corners`), vision looks in the next frame for tape of the `tape_color` setting and answers with `corners_result` (`corners.py`):

1. Convert the picture to HSV and keep pixels whose hue is within 30 degrees of the tape's and that are colourful and bright enough. (Black, white or grey tape has no hue, so for those it matches brightness instead.)
2. Wrap all the tape in its convex hull (a rubber band round it) and simplify it to four points. This works whether the tape marks only the corners or the whole edges.
3. Check each corner has tape running from it along both edges. A hidden corner fails this.
4. Order the corners top left, top right, bottom right, bottom left, as seen in the image, in normalized coordinates.

If that fails, vision looks at each patch of tape on its own, and calls it a clear corner (L-shaped), unclear (not L-shaped, partly covered, or something else of that colour) or small. From a camera at an angle, tape at the far end often looks small or unclear. If there are four likely patches, `corners` is a best guess and `message` asks staff to check it before accepting.

Otherwise `corners` is null and `message` says why, e.g. "No tape of colour #0050ff in view." or "Found only 3 clear corners. Is a corner covered or out of view?". Either way, `marks` lists the tape that was seen, and the panel flags each patch on the camera picture. The log lists them too when no corners are found.

Keep anything else of the tape's colour out of view, since it can spoil the outline. The simulated source has no picture, so it always answers null.

## Background subtraction

The `background` detector spends its first second (30 frames) learning what the empty floor looks like, and reports nobody until it has. Its status says "learning the empty floor" meanwhile. After that, pixels that differ from the learned floor by more than the `background.threshold` setting are marked, tidied up, grouped into blobs, and blobs bigger than `background.min_area` (a fraction of the image) are reported as people.

The `track_point` setting (**Track each person by** on the panel) says which point of a blob is reported. `middle` suits a camera looking straight down. `feet`, the lowest part of the blob, suits a camera at an angle, such as on a ladder: the middle of a standing person lines up with floor well behind them, up to a metre out, while their feet are on the floor. `feet` needs the camera the right way up. If someone's feet are hidden (by another person, or below the picture), they are placed too far away.

It copes with the whole room getting brighter or darker, and slowly follows gradual changes where nobody is standing. Someone standing still isn't absorbed into the floor, because people keep moving a little. Anything that doesn't change at all for a minute is: an object left on the floor, or a "ghost" where someone stood while the floor was being learned (after a restart or a camera reconnect with visitors on the floor). Staff can still press **re-learn background** on the panel (`relearn_background`), with the floor empty, to clear things straight away.

## Explain frames

While the how-it-works view is on, vision sends an `explain_frame` `explain_rate` times a second (default 5): a 320-pixel-wide JPEG, 320 × 240 for a 4:3 camera. The `live_image` setting decides what's in it:

| `live_image` | Shows |
|---|---|
| `raw` | The camera picture, with what the detector marked tinted cyan, and a green ring on each detection. |
| `blurred` | The same, but the picture is blurred so much that only large patches of colour remain. |
| `mask` (default) | What the detector marked, in white on black, with the green rings. No camera picture. |
| `hidden` | Only the green rings, on black. No camera picture, no mask. |

The simulated source has no camera, so its explain frames are the green rings on black, whatever the setting. Explain images are built and encoded in memory and never written to disk.
