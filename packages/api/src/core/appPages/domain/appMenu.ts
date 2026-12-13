import type { AppPageDeclaration } from "@getbroccoli/sdk/module";

import type { CheckedAppPage } from "./checkAppPages";

/** One page's place in the app menu. */
export interface AppMenuEntry extends NonNullable<AppPageDeclaration["menu"]> {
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
