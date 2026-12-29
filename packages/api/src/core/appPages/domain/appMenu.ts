import type { CheckedAppPage } from "./checkAppPages";
import { tabPagesOf } from "./tabLinks";

/** One page's place in the app menu. */
export type AppMenuEntry = NonNullable<CheckedAppPage["menu"]> & {
  path: string;
  /** The module whose page it opens. */
  moduleId: string;
  /** The other pages its page's tabs open, where the entry stays the active one. */
  tabPages: string[];
};

/** The pages' menu entries, by position, then path. */
export function appMenuOf(pages: readonly CheckedAppPage[]): AppMenuEntry[] {
  return pages
    .flatMap(({ menu, path, moduleId, spec }) =>
      menu ? [{ ...menu, path, moduleId, tabPages: tabPagesOf(spec) }] : [],
    )
    .sort((a, b) => a.position - b.position || a.path.localeCompare(b.path));
}
