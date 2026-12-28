# game

The floor game (`SPEC.md` 7.3): a fullscreen Phaser page shown on the projector. Owns calibration, the mapping from camera image to floor, game modes, rules and rendering.

**Boundary:** the game receives detections in camera image coordinates and does all interpretation itself. It cannot tell which input source (camera, clip, mouse, bots) produced them.

## Layout

| Path                                                       | What it does                                                                                                      |
| ---------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------- |
| `src/calibration.ts`                                       | The perspective transform from camera image to floor metres (G-1).                                                |
| `src/floor.ts`                                             | Turns detections into smoothed floor positions; knows if vision is live (G-7, G-8).                               |
| `src/screen.ts`                                            | Where the floor goes on the screen: metres to pixels.                                                             |
| `src/controller.ts`                                        | Reacts to server messages (settings, calibration, mode switching) and builds the status heartbeat.                |
| `src/modes/api.ts`                                         | **Start here to write a mode.** The mode API and how-to.                                                          |
| `src/modes/ModeScene.ts`                                   | Base class for every mode's Phaser scene.                                                                         |
| `src/modes/registry.ts`, `scenes.ts`                       | Finding modes, their scenes and their pictures.                                                                   |
| `src/modes/<id>/`                                          | One folder per mode: `mode.ts` (info and rules), `scene.ts` (drawing) and `picture.ts` (for the lobby and intro). |
| `src/modes/how-it-works/slides.ts`                         | **The words of the How it works tour.** Edit freely.                                                              |
| `src/shell/state.ts`                                       | Which state the shell is in and when it changes (SH-1, SH-2). No drawing.                                         |
| `src/shell/timings.ts`                                     | **How long everything in the shell takes.** Tune these on site.                                                   |
| `src/shell/dwell.ts`, `ring.ts`, `tutorial.ts`, `lobby.ts` | The rules for choosing by standing in circles, and the red ring. No drawing.                                      |
| `src/shell/best.ts`                                        | Today's best, kept in the browser's storage (SH-9).                                                               |
| `src/shell/teamNames.ts`                                   | **The team names.** Edit freely.                                                                                  |
| `src/shell/layout.ts`                                      | Where the floor and the yellow panels go on the screen.                                                           |
| `src/shell/ShellScene.ts`, `Painter.ts`                    | Draws the shell.                                                                                                  |
| `src/shell/screens.ts`, `screens/`, `strips.ts`            | What each state shows, and the strips beside a game.                                                              |
| `src/shell/host/`                                          | **The host's pictures and everything it says.** Edit freely.                                                      |
| `src/sounds/picks.ts`                                      | **Which sounds the game plays** (SH-19). Edit freely.                                                             |
| `src/sounds/player.ts`, `follow.ts`                        | Playing sounds, and sounds that go along with something filling up.                                               |
| `src/shell/sounds.ts`, `src/modes/<id>/sounds.ts`          | When to play each sound. No Phaser.                                                                               |
| `src/footprints.ts`                                        | Where the attract screen's footprints are at any moment.                                                          |
| `src/theme.ts`                                             | The shared look: BLSC colours, the bundled font, and notes on designing for a bright room.                        |
| `src/explain.ts`                                           | The camera view's state (G-9): the toggle, the latest picture, stale pictures, layout.                            |
| `src/explainCaptions.ts`                                   | **The camera view's wording**, one caption per detector. Edit freely.                                             |
| `src/ExplainScene.ts`                                      | Draws the camera view picture, with detections and the tape outline over it.                                      |
| `test/harness.ts`                                          | Drives a mode's rules with simulated people, for tests.                                                           |

## Layers on screen

Bottom to top: the mode, the shell, the camera view. Modes know nothing about the two above them.

- **A mode's scene** runs only while its game is being played. It draws the floor area and reports its goal, time and score, which the shell draws in the strips beside the floor.
- **The shell** (`SPEC.md` 7.9) is everything around the games: attract, tutorial, lobby, intro, wrap-up and camera lost. Between games it covers the floor area. During a game only its side strips show. If the camera is lost, the game is paused and carries on if people are still there when it's back.
- **The camera view** is a picture in the bottom right corner, switched on and off from the panel. It shows the latest picture from vision with the people the game was told about as yellow circles, the tape as a blue outline, and a caption for the active detector. It stays on top of the shell. It hides during the How it works tour, which shows the same pictures itself. A picture is only kept in memory while one of them needs it, and never stored or sent anywhere.
