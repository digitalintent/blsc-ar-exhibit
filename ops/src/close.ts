// Closes the running exhibit: `pnpm exhibit:close` (or `node ops/src/close.ts`).
// The way out when the panel can't be reached, and what the installer uses
// before it replaces files.
import { readExhibitConfig } from "./config.ts";
import { requestClose } from "./control.ts";
import { isAnswering } from "./port.ts";

const config = readExhibitConfig();
const result = await requestClose(config.dataDir);
console.log(
  {
    closed: "The exhibit is closed.",
    "not running": "The exhibit isn't running.",
    "no answer": "The exhibit didn't close. Restart the computer.",
  }[result],
);
if (result !== "no answer" && (await isAnswering(config.localUrl))) {
  console.log(
    `But another copy is still running at ${config.localUrl}. Close it where it was started, such as a terminal running "pnpm dev".`,
  );
}
process.exit(result === "no answer" ? 1 : 0);
