# vision

Reads camera frames (or a recorded clip), runs the active detector, and sends `detections` messages to the server (`SPEC.md` 7.1).

**Boundary:** vision has no opinions. It reports positions in normalized image coordinates (0 to 1, origin top left). It knows nothing about the floor, the game or the camera's mounting angle.

**Privacy:** frames stay in memory only. Never write them to disk, send them off the machine, or log them (`SPEC.md` 7.5).

## How it fits together

| File | What it does |
|---|---|
| `src/vision/sources.py` | Frame sources. `FrameSource` is the interface; `VideoFileSource` plays a clip (V-8). |
| `src/vision/detectors/` | Detectors (V-3). `base.py` is the interface, `__init__.py` the list of registered detectors, one file per detector. |
| `src/vision/detectors/background.py` | Background subtraction (V-4), the default: learns the empty floor and reports what changed. |
| `src/vision/detectors/dark_blobs.py` | The simplest detector: dark patches on a bright floor. Easily fooled, kept as a contrast for the lesson. |
| `src/vision/explain.py` | Builds the how-it-works image (C-4a) and applies the live image setting (PR-4). |
| `src/vision/simulated.py` | Simulated people for development. Makes detections directly, with no frames. |
| `src/vision/synthetic.py` | Draws synthetic floor frames for tests (D-2). |
| `src/vision/app.py` | The main loop: source, then the active detector, then a `detections` message (and an `explain_frame` while the how-it-works view is on). |

To add a detector, write a `Detector` subclass in a new file in `src/vision/detectors/` and add it to `DETECTOR_CLASSES` in `detectors/__init__.py`. Its `explain()` returns a mask (non-zero where it saw something); vision turns that into the picture.

## Background subtraction

The `background` detector spends its first second (30 frames) learning what the empty floor looks like, and reports nobody until it has. Its status says "learning the empty floor" meanwhile. After that, pixels that differ from the learned floor by more than the `background.threshold` setting are marked, tidied up, grouped into blobs, and blobs bigger than `background.min_area` (a fraction of the image) are reported as people.

It copes with the whole room getting brighter or darker, and slowly follows gradual changes where nobody is standing. Someone standing still is never absorbed into the floor. An object left on the floor stays visible until staff press **re-learn background** on the panel (`relearn_background`), with the floor empty.

## Explain frames

While the how-it-works view is on, vision sends an `explain_frame` `explain_rate` times a second (default 5): a 320-pixel-wide JPEG, 320 × 240 for a 4:3 camera. The `live_image` setting decides what's in it:

| `live_image` | Shows |
|---|---|
| `raw` | The camera picture, with what the detector marked tinted cyan, and a green ring on each detection. |
| `blurred` | The same, but the picture is blurred so much that only large patches of colour remain. |
| `mask` (default) | What the detector marked, in white on black, with the green rings. No camera picture. |
| `hidden` | Only the green rings, on black. No camera picture, no mask. |

The simulated source has no camera, so its explain frames are the green rings on black, whatever the setting. Explain images are built and encoded in memory and never written to disk.
