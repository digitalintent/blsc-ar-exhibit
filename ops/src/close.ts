// Closes the running exhibit: `pnpm exhibit:close` (or `node ops/src/close.ts`).
// The way out when the panel can't be reached, and what the installer uses
// before it replaces files.
import { readExhibitConfig } from "./config.ts";
import { requestClose } from "./control.ts";

const result = await requestClose(readExhibitConfig().dataDir);
console.log(
  {
    closed: "The exhibit is closed.",
    "not running": "The exhibit isn't running.",
    "no answer": "The exhibit didn't close. Restart the computer.",
  }[result],
);
process.exit(result === "no answer" ? 1 : 0);
