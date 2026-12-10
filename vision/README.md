# vision

Reads camera frames (or a recorded clip), runs the active detector, and sends `detections` messages to the server (`SPEC.md` 7.1).

**Boundary:** vision has no opinions. It reports positions in normalized image coordinates (0 to 1, origin top left). It knows nothing about the floor, the game or the camera's mounting angle.

**Privacy:** frames stay in memory only. Never write them to disk, send them off the machine, or log them (`SPEC.md` 7.5).
