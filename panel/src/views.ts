/**
 * The panel's two views (SPEC.md P-10). The view is kept in the address, so a
 * reload stays on it and nothing is stored. It's only layout: the server
 * decides what a password is needed for.
 */
export type View = "today" | "setup";

export function viewFromHash(hash: string): View {
  return hash === "#setup" ? "setup" : "today";
}
