// GENERATED FILE. Do not edit by hand.
// Source: contract/schemas/*.schema.json. Regenerate: pnpm --filter @blsc/contract generate

import type { ExhibitSettings } from "./messages.ts";

/** Settings used until the server sends `settings`, and stored by the server on first run. */
export const DEFAULT_SETTINGS: ExhibitSettings = {
  "live_image": "mask",
  "attract_after_seconds": 30,
  "floor": {
    "width": 4,
    "height": 3
  },
  "floor_rotation": 0,
  "tape_color": "#0050ff",
  "explain_rate": 5,
  "track_point": "middle",
  "background": {
    "threshold": 30,
    "min_area": 0.002
  },
  "locked_mode": null,
  "tutorial": true,
  "finish_spot": true,
  "floor_choices": true
};
