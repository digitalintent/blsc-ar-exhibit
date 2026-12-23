# Shell design

How the shell looks and behaves on the wall. The rules are in [`SPEC.md`](../SPEC.md) section 7.9. Everything here is flexible (`SPEC.md` section 3): use judgment, and change it when the wall or the visitors show it's wrong.

The images in `images/shell/` are mockups at 1280 × 720 for a 2.2 × 1.8 m floor. Match their layout, proportions and feel. Lay everything out from the screen and floor size, because both will change.

## Build order

A suggested order. Each step leaves the exhibit working, and can be one or more pull requests.

1. **States and frame.** The state logic (SH-1, SH-2, SH-11, SH-13), the yellow panel, side strips, host and logos. Modes report their goal, score and timer to the strips.
2. **Tutorial and lobby.** The dwell circle, the tutorial, the lobby and the red ring. Try this on the real floor early, because the ring is the least proven idea.
3. **Intro, finish spot and staff controls.** Includes the new settings and messages in `contract/`, and the panel controls (P-9).
4. **States of matter challenge** (M-3).
5. **Wrap-up and today's best** (SH-9). Until it exists, a finished game goes straight back to the lobby.

Built so far: step 1, step 2, a simple intro and a simple wrap-up. Still to come: the finish spot, the rest of the panel controls (lock, end game, go to the lobby), a goal picture in the strips, the States of matter challenge and today's best.

## Principles

1. **House lights up, house lights down.** The shell is bright: BLSC's yellow, navy and red on white. Each game is its own world and usually dark. The change between them tells people when they're choosing and when they're playing.
2. **Keep the floor clear.** Words and numbers go in the yellow panel or strips.
3. **Show it, then say it.** A 4-year-old should follow by watching. Text is there for the adult beside them.
4. **One idea at a time.** One heading and one speech bubble on screen, with a few words in each.
5. **Read from 5 m.** The smallest text is about 1/28 of the screen height (26 px at 720).
6. **Forgive the delay.** The picture may reach the wall late, so nothing depends on fast reactions. Use slow fades and no random shaking.

## Layout

| Region | Shell states                                                                     | Intro and playing                         |
| ------ | -------------------------------------------------------------------------------- | ----------------------------------------- |
| Yellow | One panel on the left, 31% of the width                                          | A strip on each side, at least 12.5% each |
| Floor  | Fitted in the rest with a margin, on white, with navy corner marks like the tape | Fitted between the strips at full height  |
| Host   | Bottom of the panel, bubble above                                                | Bottom of the left strip, bubble above    |

The floor is drawn smaller in shell states than in a game. Ease between the two sizes over about 0.6 s, so people see their marker move with the floor instead of jump.

## Colours and type

Use `BRAND` in `game/src/theme.ts`: yellow `#F7DB02`, navy `#213E80`, deep navy `#0B0D63`, red `#EC321E`, white. Add a pale navy tint `#DCE4F6` for unfilled rings and rows.

- Navy is for text, corner marks and people's markers.
- On the floor, red is only for P1: the ring, its spot and the fill of what P1 is choosing.
- Yellow never carries text or thin lines on white, where it disappears.
- Poppins 800 for headings and 700 for everything else.

## Screens

| State         | Image                               | Panel or strips                                       | Floor                                                            |
| ------------- | ----------------------------------- | ----------------------------------------------------- | ---------------------------------------------------------------- |
| `attract`     | [1](images/shell/1-attract.png)     | Exhibit name. "Come and play!"                        | BLSC logo, "Step onto the floor", credit, wandering footprints   |
| `tutorial`    | [2](images/shell/2-tutorial.png)    | "That dot is you". Walk, then stand in the circle     | Markers with short trails, one circle, a skip circle             |
| `lobby`       | [3](images/shell/3-lobby.png)       | "Pick a game". Grab the ring, then stand on a game    | Game circles showing each game's world, red ring spot            |
| `intro`       | [4](images/shell/4-game-intro.png)  | "Ready?"                                              | Game name, one line, an animation of markers doing it            |
| `playing`     | [5](images/shell/5-in-game.png)     | Left: goal, picture, host. Right: timer, score, round | The game and the finish spot                                     |
| `wrap_up`     | [6](images/shell/6-wrap-up.png)     | Result and praise by team name                        | Today's best three, the score as pictures, a bar until the lobby |
| `camera_lost` | [7](images/shell/7-camera-lost.png) | "I can't see the floor. Back soon!"                   | A closed eye, host asleep                                        |

In the lobby, the bubble follows what's happening: how to get the ring when nobody has it, then where to stand once someone does. If a group isn't among today's best three, show their own row under the third.

## Logos and credit

Files are in `game/public/assets/logos/`.

| File                           | Where                                                                 | Size                                                                   |
| ------------------------------ | --------------------------------------------------------------------- | ---------------------------------------------------------------------- |
| `blsc-logo.png`                | `attract`: top centre of the floor area, on white                     | About 30% of the screen height                                         |
| `digital-intent-full-name.svg` | `attract`: bottom centre of the floor area after "Built by", on white | About 22% of the screen width, and smaller than the BLSC logo's height |
| `blsc-microscope.png`          | `intro` and `playing`: bottom of the right strip, opposite the host   | About 21% of the screen height                                         |

- The full BLSC logo goes on white only. Its yellow dividers disappear on the yellow panel. The red mark works on both.
- The Digital Intent logo file is the version for light backgrounds. Don't put it on a dark game.
- Keep footprints and other moving things away from both logos.
- The tutorial, lobby and wrap-up carry no logos, to keep one idea on screen.
- The BLSC files are small PNGs (428 × 469). Replace them with vector files when BLSC supplies them.

## Markers

- **Person:** navy dot in a navy ring. The same marker in every shell state.
- **P1:** a white disc with a thick red ring and "P1", so it doesn't rely on colour alone.
- **In a game:** the mode draws people its own way.

## Starting values

First guesses. Keep them together as named constants and tune them on site.

| What                                                  | Value                                                                   |
| ----------------------------------------------------- | ----------------------------------------------------------------------- |
| Dwell to choose                                       | 2 s                                                                     |
| Dwell on the finish spot                              | 4 s                                                                     |
| Dwell drain when someone is missed                    | Same speed as filling                                                   |
| Tutorial timeout                                      | 30 s                                                                    |
| Lobby timeout                                         | 60 s                                                                    |
| Intro                                                 | 5 s                                                                     |
| Wrap-up                                               | 10 s                                                                    |
| Ring returns to its spot after losing P1              | 2 s                                                                     |
| Farthest the ring looks for P1 from its last position | 0.5 m                                                                   |
| Game circle radius                                    | 0.38 m                                                                  |
| Tutorial circle radius                                | 0.35 m                                                                  |
| Finish spot                                           | Drawn 0.18 m radius, counts within 0.3 m, centre 0.25 m from both edges |
| States of matter                                      | 5 rounds, 15 s each                                                     |

## What a mode gives the shell

Names are suggestions. Extend `ModeInfo` with the fixed parts:

- fewest people (default 1), one-line instruction, lobby picture, whether it shows in the lobby (default yes)

During play the mode reports, and the shell draws:

- goal text and picture, seconds left and total, score with its label, round and number of rounds, an optional line for the host
- when it has finished, with the result heading and final score

The mode receives the area covered by the finish spot along with the people and floor size.

## Host

The axolotl is a placeholder until BLSC agrees on the character. It needs three poses to start: talking, happy and asleep. Keep the drawing and all its lines in one folder.

Lines are friendly and short, up to about eight words. The host encourages and never scolds.
