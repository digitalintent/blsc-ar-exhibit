/**
 * The message contract shared by every component (SPEC.md section 6).
 *
 * The JSON Schemas in `contract/` at the repo root are the source of truth
 * (SPEC.md C-2a). This package gives TypeScript code types and validators
 * for those schemas.
 */

/** Contract version carried in every message as `"v"` (SPEC.md C-2). */
export const CONTRACT_VERSION = 0;
