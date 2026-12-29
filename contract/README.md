# Message contract

Every message the components exchange is defined here as a JSON Schema. These schemas are the source of truth (`SPEC.md` C-2a). The Python and TypeScript code both validate against them, and the TypeScript types are generated from them.

## Messages

| Type                 | From → to                      | Purpose                                    | Spec      |
| -------------------- | ------------------------------ | ------------------------------------------ | --------- |
| `hello`              | any client → server            | First message: which component this is     | C-1       |
| `status`             | any client → server → panel    | Heartbeat and health (at least every 2 s)  | C-4, P-5  |
| `connections`        | server → panel                 | Who is connected, with their latest status | S-4       |
| `detections`         | vision (or stand-in) → game    | What the detector found in one frame       | C-3       |
| `explain_frame`      | vision → game                  | How the detector sees the scene (image)    | C-4a, G-9 |
| `preview_frame`      | vision → previewing panels     | The real camera picture, for staff         | P-14      |
| `set_mode`           | panel → game                   | Switch mode                                | P-2       |
| `reset_mode`         | panel → game                   | Restart the current mode                   | P-2       |
| `end_game`           | panel → game                   | End the current game                       | P-9       |
| `go_to_lobby`        | panel → game                   | Go to the lobby                            | P-9       |
| `close_exhibit`      | panel → server                 | Close the whole exhibit                    | P-12      |
| `set_detector`       | panel → vision                 | Switch detector                            | V-6, P-3  |
| `relearn_background` | panel → vision                 | Re-learn the empty floor                   | V-5, P-3  |
| `request_corners`    | panel → vision                 | Find the tape corners                      | V-7, P-4  |
| `corners_result`     | vision → panel, game           | The corners found, a best guess or why not | V-7, P-4  |
| `set_calibration`    | panel → server (stored) → game | Accept corners as the calibration          | G-1, S-3  |
| `set_explain_view`   | panel → server → game, vision  | Show or hide the camera view on the wall   | G-9       |
| `set_preview`        | panel → server → vision        | Send camera pictures to this panel only    | P-14      |
| `auth`               | panel → server                 | Staff log in with the panel password       | P-6       |
| `auth_result`        | server → that panel            | Whether the login worked                   | P-6       |
| `update_settings`    | logged-in panel → server       | Change some settings                       | C-4b, S-3 |
| `settings`           | server → all                   | All current settings (on connect, change)  | C-4b, S-3 |
| `error`              | server → one client            | A message was rejected, and why            | C-4       |

`common.schema.json` holds shared building blocks (points, timestamps, names, settings) and is not a message.

`defaults/settings.json` holds the default exhibit settings (`SPEC.md` C-4b). Both sides test that it is valid, and TypeScript gets it as `DEFAULT_SETTINGS`.

## Rules

- Every message has `"v"` (contract version, currently `0`) and `"type"`.
- Coordinates are normalized camera image coordinates: 0 to 1, origin top left. Only the game converts them to floor positions.
- Within a version, changes are **additive only**: new optional fields or new message types. Consumers ignore fields and message types they do not recognise.
- A breaking change increments `v` and updates `SPEC.md` section 6.

## Logging in

A panel gets nothing from the server, and every message in the table from a panel is refused with an `error`, until it sends `auth` with the right password (`SPEC.md` P-6). The exceptions are `hello`, `status` and `auth` itself. Even then it gets camera pictures (`preview_frame`) only while it previews. The game's pictures (`explain_frame`) reach a game page only if it runs on the server's computer (`server/src/local.ts`). The server's password comes from the `PANEL_PASSWORD` environment variable. If it is not set, nobody can log in.

## On connect

After `hello`, or for a panel after logging in, the server brings a component up to date: `settings` to all, `connections` to the panel, `set_calibration` to the game (if calibrated), `set_explain_view` to the game and vision, and `set_preview` to vision.

## Changing the contract

In one pull request:

1. Edit or add the schema in `schemas/`.
2. Add examples in `examples/<type>/`: at least one `valid_*.json`, and an `invalid_*.json` for each rule worth protecting. Name invalid examples after the rule they break.
3. Regenerate the TypeScript types (and `DEFAULT_SETTINGS`): `pnpm --filter @blsc/contract generate`.
4. Update `SPEC.md` section 6 and the table above.
5. Run `pnpm check`. Both the Python and TypeScript contract tests run every example.
