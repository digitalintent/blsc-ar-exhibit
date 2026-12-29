/**
 * The panel's two views (SPEC.md P-10). The view is kept in the address, so a
 * reload stays on it and nothing is stored. Both are behind the
 * staff password (P-6).
 */
export type View = "today" | "setup";

export function viewFromHash(hash: string): View {
  return hash === "#setup" ? "setup" : "today";
}
