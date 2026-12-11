# game

The floor game (`SPEC.md` 7.3): a fullscreen Phaser page shown on the projector. Owns calibration, the mapping from camera image to floor, game modes, rules and rendering.

**Boundary:** the game receives detections in camera image coordinates and does all interpretation itself. It cannot tell which input source (camera, clip, mouse, bots) produced them.

## Layout

| Path                                                | What it does                                                                                       |
| --------------------------------------------------- | -------------------------------------------------------------------------------------------------- |
| `src/calibration.ts`                                | The perspective transform from camera image to floor metres (G-1).                                 |
| `src/floor.ts`                                      | Turns detections into smoothed floor positions; knows if vision is live (G-7, G-8).                |
| `src/screen.ts`                                     | Where the floor goes on the screen: metres to pixels.                                              |
| `src/controller.ts`                                 | Reacts to server messages (settings, calibration, mode switching) and builds the status heartbeat. |
| `src/modes/api.ts`                                  | **Start here to write a mode.** The mode API and how-to.                                           |
| `src/modes/ModeScene.ts`                            | Base class for every mode's Phaser scene.                                                          |
| `src/modes/registry.ts`, `switcher.ts`, `scenes.ts` | Finding modes and switching between them.                                                          |
| `src/modes/<id>/`                                   | One folder per mode: `mode.ts` (info and rules) and `scene.ts` (drawing).                          |
| `test/harness.ts`                                   | Drives a mode's rules with simulated people, for tests.                                            |
