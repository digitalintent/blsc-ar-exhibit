# game

The floor game (`SPEC.md` 7.3): a fullscreen Phaser page shown on the projector. Owns calibration, the mapping from camera image to floor, game modes, rules and rendering.

**Boundary:** the game receives detections in camera image coordinates and does all interpretation itself. It cannot tell which input source (camera, clip, mouse, bots) produced them.
