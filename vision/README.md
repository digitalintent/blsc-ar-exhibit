# vision

Reads camera frames (or a recorded clip), runs the active detector, and sends `detections` messages to the server (`SPEC.md` 7.1).

**Boundary:** vision has no opinions. It reports positions in normalized image coordinates (0 to 1, origin top left). It knows nothing about the floor, the game or the camera's mounting angle.

**Privacy:** frames stay in memory only. Never write them to disk, send them off the machine, or log them (`SPEC.md` 7.5).

## How it fits together

| File | What it does |
|---|---|
| `src/vision/sources.py` | Frame sources. `FrameSource` is the interface; `VideoFileSource` plays a clip (V-8). |
| `src/vision/detectors/` | Detectors (V-3). `base.py` is the interface, `__init__.py` the list of registered detectors, one file per detector. |
| `src/vision/simulated.py` | Simulated people for development. Makes detections directly, with no frames. |
| `src/vision/synthetic.py` | Draws synthetic floor frames for tests (D-2). |
| `src/vision/app.py` | The main loop: source, then the active detector, then a `detections` message. |

To add a detector, write a `Detector` subclass in a new file in `src/vision/detectors/` and add it to `DETECTOR_CLASSES` in `detectors/__init__.py`.
