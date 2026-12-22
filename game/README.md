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
| `src/attract.ts`                                    | When to show the attract screen (G-5, G-7): the timers, no drawing.                                |
| `src/AttractScene.ts`                               | Draws the attract screen over the mode, with "Waiting for the camera…" when vision is down.        |
| `src/footprints.ts`                                 | Where the attract screen's wandering footprints are at any moment.                                 |
| `src/theme.ts`                                      | The shared look: BLSC colours, the bundled font, and notes on designing for a bright room.         |
| `src/explain.ts`                                    | The how-it-works view's state (G-9): the toggle, the latest picture, stale pictures, layout.       |
| `src/explainCaptions.ts`                            | **The how-it-works wording**, one caption per detector. Edit freely.                               |
| `src/ExplainScene.ts`                               | Draws the how-it-works picture, with detections and the tape outline over it.                      |
| `test/harness.ts`                                   | Drives a mode's rules with simulated people, for tests.                                            |

## Layers on screen

Bottom to top: the active mode, the attract screen, the how-it-works view. Modes know nothing about the two above them.

- **Attract** shows when nobody has been on the floor for `attract_after_seconds` (a setting, applied live), or as soon as vision stops sending detections. The mode keeps running underneath, dimmed. It goes away once someone has been on the floor for half a second. If it showed because the floor was empty, the mode restarts then, so a new group gets a fresh game. After a camera dropout the game carries on as it was.
- **How it works** is a picture in the bottom right corner, switched on and off from the panel. It shows the latest picture from vision with the people the game was told about as yellow circles, the tape as a blue outline, and a caption for the active detector. It stays on top of attract. The picture is only kept in memory while the view is on, and never stored or sent anywhere.
