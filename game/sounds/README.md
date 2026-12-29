# Sound drafts

Draft sound effects for the exhibit ([issue 61](https://github.com/digitalintent/blsc-ar-exhibit/issues/61)), made in [Strudel](https://strudel.cc). The game plays the ones picked in [`../src/sounds/picks.ts`](../src/sounds/picks.ts). The rest are drafts.

There are 25 sounds for 22 moments, and each has two versions:

- **Wood** is a soft mallet on wooden bars.
- **Glass** is bells and airy pads.

Every note comes from one scale, D major pentatonic (D E F♯ A B), so sounds that overlap still fit together, and a wood sound can sit beside a glass one.

## Listen

From the repo root:

```sh
pnpm --filter @blsc/game exec vite sounds
```

Open the address it prints. You can play each sound, play several in the order the game would, pick favourites and copy the picks.

## What's here

| Path                   | What it is                                                                 |
| ---------------------- | -------------------------------------------------------------------------- |
| `moments.json`         | Every sound: its moment, the feeling to aim for and how loud it is         |
| `<sound>/wood.strudel` | The pattern that makes the sound. The same for `glass.strudel`             |
| `<sound>/wood.mp3`     | The sound itself, made from the pattern. Don't edit it: change the pattern |
| `index.html`           | The listening page                                                         |
| `render/`              | The script that turns patterns into MP3s                                   |

## Swap a sound in the game

Change `wood` to `glass`, or the other way round, in `../src/sounds/picks.ts`. "Star lit" is different: the game plays one bell per star, so it needs a recording with the notes 4 seconds apart, like `14-star-lit/glass-notes.strudel`. If you change the bells in `glass.strudel`, change them there too.

## Change a sound

1. Press "Tinker in Strudel" on the listening page, or paste a `.strudel` file into [strudel.cc](https://strudel.cc). Press Ctrl+Enter to play and to hear each change.
2. Paste the new pattern back into its file.
3. Make the MP3 again (below).

Each cycle is one play of the sound. Strudel repeats it, with a gap, until you stop it with Ctrl+. (full stop).

Good things to try first: the notes in `note("…")`, `release` for how long notes ring, `room` for echo, and `fm` for how hard the mallet or glass is struck.

Keep to Strudel's built-in synths and noise, and to the five notes. A test checks both (`game/test/sounds.test.ts`).

## Make the MP3s

You need [ffmpeg](https://ffmpeg.org). Then, in `game/sounds/render/`:

```sh
npm install --no-package-lock
npx playwright install chromium
node render.mjs          # all of them
node render.mjs 14 16    # only sounds 14 and 16
```

The script trims the silence and gives both versions of a sound the same loudness, so neither wins just by being louder. Patterns with noise or echo come out slightly different each time.

## Licences

The patterns and sounds were made for this project and share its licence. Strudel itself is AGPL, so it isn't a dependency of the game. Only the script in `render/` uses it, and that folder is outside the pnpm workspace.
