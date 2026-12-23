# panel

The operator panel (`SPEC.md` 7.4): staff controls in a laptop or phone browser on the staff network. Switch modes and detectors, recalibrate, and check component status.

**Boundary:** the panel only sends control messages and displays status. It holds no game or vision logic.

## Files

| File              | What it does                                                                  |
| ----------------- | ----------------------------------------------------------------------------- |
| `src/main.ts`     | Connects to the server and draws the page. Thin: the decisions are elsewhere. |
| `src/requests.ts` | What staff asked for and are waiting to see happen.                           |
| `src/feedback.ts` | Short messages, and buttons that need a second click.                         |
| `src/picture.ts`  | Draws the camera picture with corners and tape on top.                        |
| `src/style.css`   | The look: three columns on a laptop, one on a phone.                          |
| `src/messages.ts` | Every message the panel sends.                                                |
| `src/status.ts`   | The top bar, problems and status table (P-5).                                 |
| `src/controls.ts` | Which controls are usable and why not; the mode and detector pickers.         |
| `src/login.ts`    | The login state machine (P-6), including logging in again after a reconnect.  |
| `src/settings.ts` | The settings: showing, checking, and working out what changed.                |
| `src/corners.ts`  | The corner preview geometry (P-4) and the explain image's data URL.           |

## Rules

- Data from the network is shown with `textContent` or as an attribute, never `innerHTML`.
- Camera-derived images appear only while logged in. The password is kept in memory only (see `docs/DECISIONS.md`).
- To try logging in during development: `PANEL_PASSWORD=test pnpm dev`, then open <http://localhost:5174/panel/>.
