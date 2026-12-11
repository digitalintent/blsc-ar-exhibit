# tools/mouse

A developer stand-in for vision (`SPEC.md` D-1). Click or touch a picture of the camera image to place people, and the page sends `detections` messages just like vision does, so you can play the game without a camera.

Run `pnpm dev:mouse` from the repo root and open <http://localhost:5175>. It starts the server, game and panel but not vision, so the two sources don't mix.

- **Click** to place a person. They stay put.
- **Drag** a person to move them.
- **Right-click** (or Ctrl-click) a person to remove them.
- **Touchscreen:** each finger touching the image is a person while it's down, so several people can test at once. A finger can also drag placed people.
- **Clear** removes everyone.

It sends a `detections` message 30 times a second, with an empty list when nobody is placed, because the game treats silence as a lost camera.

The logic is in `src/floor.ts` and tested in `test/`. `src/main.ts` only wires it to the page.
