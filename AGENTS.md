# AGENTS.md

Guidance for anyone, human or AI agent, contributing to this repository. Requirements live in `SPEC.md`. This file covers how we work.

## What we're building

A floor game for a science centre that is also a lesson in how computers see. Code that's easy to explain is part of the product.

## Principles

1. **Readable over clever.** Students and volunteers should be able to follow the code. Prefer plain names, short functions and comments that explain why.
2. **Respect the boundaries.** Vision reports what it sees and nothing more. The game owns calibration, interpretation and rules. The server only relays and stores configuration. Do not leak logic across these lines.
3. **The contract is the seam.** Components talk only through the message contract (`SPEC.md` section 6). Do not change it without updating the spec and the contract tests in the same change.
4. **Privacy is not negotiable.** Never write camera frames to disk, never send them off the machine, and never add logging that captures images.
5. **It runs unsupervised.** Assume nobody is watching. Handle disconnects, empty floors and bad input without crashing.
6. **Working before polished.** Presentation (visuals, explainer content, panel UI) will change after feedback from the science centre. Keep it simple and easy to replace.
7. **Small, reviewable changes.** One concern per pull request.

## Guardrails

- Every change comes with tests. Contract, calibration, detectors and mode logic all have automated tests (`SPEC.md` D-2).
- CI must pass before merge.
- Develop against stand-in inputs (mouse, bots, recorded clips). A ceiling camera is not required to contribute.
- If the spec is ambiguous or wrong, raise it and update `SPEC.md` rather than quietly working around it.
- No new dependencies without a reason stated in the pull request.

## Repository layout

| Path | What lives there |
|---|---|
| `contract/` | JSON Schemas and example messages. The source of truth for every message (`SPEC.md` C-2a). |
| `packages/contract/` | TypeScript types and validators for the contract. |
| `packages/client/` | Reconnecting WebSocket client used by the game, panel and tools. |
| `vision/` | Python vision component (uv project). |
| `server/` | Node.js message hub. |
| `game/` | Phaser game page. |
| `panel/` | Operator panel page. |
| `packaging/` | Builds the Windows installer, and the test that installs and uses it. |
| `tools/` | Developer-only tools (stand-in input sources, recorder). Never part of normal operation. |

## Setup

You need:

- **Node.js 24** (see `.nvmrc`) and **pnpm 10** (`corepack enable` sets this up from `package.json`).
- **uv** ([install guide](https://docs.astral.sh/uv/getting-started/installation/)). uv installs the pinned Python version (3.12) for you.

Then, from the repo root:

```sh
pnpm install                     # TypeScript dependencies for all workspaces
uv sync --directory vision       # Python environment for vision
```

## Commands

Run everything from the repo root.

| Command | What it does |
|---|---|
| `pnpm check` | **Run this before every pull request.** Lint, typecheck, test and build everything, TypeScript and Python. Same as CI. |
| `pnpm lint` | ESLint and Prettier check (TypeScript, JSON, Markdown). |
| `pnpm format` | Auto-format with Prettier. |
| `pnpm typecheck` | TypeScript type checking in every workspace. |
| `pnpm test` | Vitest in every workspace. |
| `pnpm py:lint` | Ruff lint and format check for `vision/`. |
| `pnpm py:format` | Auto-format and auto-fix `vision/` with Ruff. |
| `pnpm py:test` | Pytest for `vision/`. |

Run a single workspace with `pnpm --filter @blsc/server test` (or `game`, `panel`, `contract`, `client`, `mouse`).

## Running it

| Command | What it does |
|---|---|
| `pnpm dev` | **Development.** Starts the server, the game and panel dev servers (live reload), and vision with simulated people. Open the game at <http://localhost:5173> and the panel at <http://localhost:5174/panel/>. |
| `pnpm dev:camera` | **Development with a webcam.** Like `pnpm dev`, but vision reads camera 0 (a laptop webcam or USB camera) and runs the background detector. Set `PANEL_PASSWORD` to log in to the panel and see what vision sees. Steps, and macOS and Windows camera permissions, are in [`vision/README.md`](vision/README.md#using-a-webcam). |
| `pnpm dev:mouse` | **Development without vision.** Like `pnpm dev`, but people come from the mouse and touch page at <http://localhost:5175> instead of simulated vision: click to place, drag to move, right-click to remove, and each finger on a touchscreen is a person (see `tools/mouse/README.md`). |
| `pnpm build` | Builds the game and panel pages into `game/dist` and `panel/dist` (and the mouse tool into `tools/mouse/dist`, so CI checks it builds). |
| `pnpm exhibit` | **Exhibit run mode, for the exhibit workstation.** Runs the server, vision (camera by default) and the game in a fullscreen kiosk browser, restarts any of them that stops, and writes rotating logs to `data/logs/`. Settings go in `data/exhibit.env`. Add `--no-browser` to run without the browser; try it without a camera with `VISION_ARGS="--source simulated" pnpm exhibit --no-browser`. Run `pnpm build` first. The supervisor is in `ops/`; setup and start on boot are in [`docs/exhibit-setup.md`](docs/exhibit-setup.md). |
| `pnpm exhibit:close` | Closes the exhibit started with `pnpm exhibit`, for when the panel can't be reached. |
| `pnpm package` | Builds the self-contained folder the Windows installer is made from (`packaging/`). Run `pnpm build` first. Releasing is in [`docs/releasing.md`](docs/releasing.md). |
| `pnpm start` | **Exhibit.** Runs the server (which serves the built pages at <http://localhost:8080> and `/panel/`) and vision. Run `pnpm build` first. |
| `pnpm vision --help` | Vision options: server URL, source, camera, detector, number of simulated people, rate. |
| `pnpm vision --list-cameras` | Tries cameras 0 to 5 and says which work and at what size. Use one with `pnpm vision --source camera --camera N` (add `--width` and `--height` to ask for another size; the default is 1280 × 720). |
| `pnpm vision --source file --file PATH` | Vision on a recorded clip instead of simulated people (`SPEC.md` V-8). The clip loops; add `--no-loop` to stop at the end. The default `background` detector learns the empty floor from the first second, so start clips with nobody in view (or press "re-learn background"). Keep clips of real people outside the repo (PR-3). |

Server settings come from environment variables:

- `PORT` (default 8080).
- `HOST` (default `127.0.0.1`). Use `0.0.0.0` on the exhibit so staff phones can reach the panel.
- `DATA_DIR` (default `./data`).
- `PANEL_PASSWORD`: the staff password for the operator panel. It's needed to see camera images and change settings (`SPEC.md` P-6). If it isn't set, nobody can log in. To try logging in while developing, run `PANEL_PASSWORD=test pnpm dev` (in PowerShell: `$env:PANEL_PASSWORD="test"; pnpm dev`).

Exhibit settings that staff change from the panel (live image, tape colour, floor size and so on) are stored by the server in `DATA_DIR/config.json`. Defaults are in `contract/defaults/settings.json`.

## Adding a game mode

A mode is one folder, `game/src/modes/<id>/`, with a `mode.ts` (its name, category, description and rules) and a `scene.ts` (how it looks). The game finds it by itself. Start from `game/src/modes/api.ts`, copy `game/src/modes/dots/`, and test the rules with the harness in `game/test/harness.ts`.

## Working on the shell

The shell is everything around the games: attract, tutorial, lobby, intro, side strips and wrap-up. Its behaviour is in `SPEC.md` section 7.9, and its look, starting values and build order are in [`docs/shell-design.md`](docs/shell-design.md).

## Decisions

Decisions that aren't obvious from the code or the spec are recorded in [`docs/DECISIONS.md`](docs/DECISIONS.md). Add an entry when you make one.

Pieces marked `WALKING SKELETON` in the code are placeholders for MVP work. Replace them; don't build on them.
