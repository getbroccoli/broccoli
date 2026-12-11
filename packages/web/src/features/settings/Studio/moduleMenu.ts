type MenuPage = { moduleId?: string | null; label: string; path: string };
type MenuProcess = { moduleId: string; key: string; menu: { label: string } | null };

/** The app menu as live shows it: the pages and the processes with an entry. */
export type ModuleMenu = { pages: readonly MenuPage[]; processes: readonly MenuProcess[] };

/** The module's first entry in the app menu, as the name and the address it opens. */
export type ModuleMenuEntry =
  | { kind: "page"; label: string; path: string }
  | { kind: "process"; label: string; moduleId: string; key: string };

/**
 * The first menu entry that opens the module: its page, else its first process with one. Null
 * when the menu does not show it, such as a module live does not run yet.
 */
export function moduleMenuEntryOf(
  menu: ModuleMenu,
  moduleId: string | null,
): ModuleMenuEntry | null {
  if (!moduleId) return null;
  const page = menu.pages.find((one) => one.moduleId === moduleId);
  if (page) return { kind: "page", label: page.label, path: page.path };
  const process = menu.processes.find((one) => one.moduleId === moduleId && one.menu !== null);
  return process?.menu
    ? { kind: "process", label: process.menu.label, moduleId: process.moduleId, key: process.key }
    : null;
}
