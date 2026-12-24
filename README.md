# BIG Little AR Arcade

A projected group game for the Big Little Science Centre (BLSC) in Kamloops, and a hands-on lesson in how computers see.

A ceiling camera looks down at a taped-out area of floor. Software works out where people are standing, and the wall projector shows the play area from above with each person as a token. Visitors play by moving around. A "how it works" view shows what the computer actually detects, so visitors can compare how different detection methods see the same scene.

Built by the [Digital Intent Learning Society](https://github.com/digitalintent) and donated to BLSC. The code is public so students, volunteers and other science centres can learn from it and build on it.

**Work at the science centre?** Download the [latest version](https://github.com/digitalintent/blsc-ar-exhibit/releases/latest) and follow the [staff guide](docs/staff-guide.md).

## How it fits together

```
camera ─▶ vision (Python) ─▶ server (Node) ─▶ game (browser) ─▶ projector
                                  ▲
                                  └──▶ operator panel (phone browser, staff only)
```

| Component   | What it does                                                                        |
| ----------- | ----------------------------------------------------------------------------------- |
| `vision/`   | Reads camera frames and reports where it sees people. Knows nothing about the game. |
| `server/`   | Relays messages between components, serves the web pages, stores configuration.     |
| `game/`     | Calibration, game rules and rendering. A fullscreen Phaser page.                    |
| `panel/`    | Staff controls, opened from a phone on the staff network.                           |
| `contract/` | JSON Schemas for every message the components exchange.                             |

Components only talk through the message contract in `contract/`. Live camera, recorded clips, a mouse or simulated players all produce the same messages, so **you do not need a ceiling camera to contribute.**

## Try it

You need Node.js 24, pnpm and [uv](https://docs.astral.sh/uv/). No camera needed.

```sh
pnpm install
uv sync --directory vision
pnpm dev
```

Open the game at <http://localhost:5173> to see simulated people as dots, and the operator panel at <http://localhost:5174/panel/>. To place people yourself with a mouse or touchscreen instead, run `pnpm dev:mouse` and open <http://localhost:5175>. To try real vision with your laptop webcam, run `pnpm dev:camera` (see [`vision/README.md`](vision/README.md#using-a-webcam)). See [`AGENTS.md`](AGENTS.md) for all commands.

To set up the exhibit on its workstation, see [`docs/exhibit-setup.md`](docs/exhibit-setup.md).

## Privacy

Video is processed on the exhibit computer and nowhere else. Frames are never saved to disk or sent off the machine. See `SPEC.md` section 7.5.

## Documentation

- [`SPEC.md`](SPEC.md): what we're building and why (requirements).
- [`docs/shell-design.md`](docs/shell-design.md): how the shell around the games looks, with screen images.
- [`docs/staff-guide.md`](docs/staff-guide.md): starting, closing and updating the exhibit, for BLSC staff.
- [`docs/releasing.md`](docs/releasing.md): how to publish a new version.
- [`AGENTS.md`](AGENTS.md): how we work, for humans and AI agents. Includes setup and commands.

## Licence

Apache License 2.0. See [`LICENSE`](LICENSE) and [`NOTICE`](NOTICE). If you redistribute this work, keep the NOTICE file with it.
