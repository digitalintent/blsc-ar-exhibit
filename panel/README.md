# panel

The operator panel (`SPEC.md` 7.4): a page for staff in a laptop or phone browser on the staff network. All of it is behind the staff password (P-6). It has two views. **Today** shows what's on the wall, starts and ends games, and says what to do if something's wrong. **Setup** is for installing: camera, corners, floor and detector.

**Boundary:** the panel only sends control messages and displays status. It holds no game or vision logic.

## Files

| File              | What it does                                                                  |
| ----------------- | ----------------------------------------------------------------------------- |
| `src/main.ts`     | Connects to the server and draws the page. Thin: the decisions are elsewhere. |
| `src/today.ts`    | What Today says is showing, and which buttons would do something.             |
| `src/advice.ts`   | Turns component health into what to do about it.                              |
| `src/views.ts`    | Which view the address asks for.                                              |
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
- Nothing but the login is shown before the password, and the server enforces it. The password is kept in memory only (see `docs/DECISIONS.md`).
- To use the panel during development: `PANEL_PASSWORD=test pnpm dev`, then open <http://localhost:5174/panel/>.
