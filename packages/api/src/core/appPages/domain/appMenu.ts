import type { CheckedAppPage } from "./checkAppPages";

/** One page's place in the app menu. */
export interface AppMenuEntry {
  label: string;
  position: number;
  path: string;
  /** The module whose page it opens. */
  moduleId: string;
}

/** The pages' menu entries, by position, then path. */
export function appMenuOf(pages: readonly CheckedAppPage[]): AppMenuEntry[] {
  return pages
    .flatMap(({ menu, path, moduleId }) => (menu ? [{ ...menu, path, moduleId }] : []))
    .sort((a, b) => a.position - b.position || a.path.localeCompare(b.path));
}
