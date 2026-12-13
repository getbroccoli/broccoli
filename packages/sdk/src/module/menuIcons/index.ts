/** Icons available on a module's sidebar entries. */
export const MENU_ICONS = [
  "kanban",
  "list-checks",
  "folder",
  "briefcase",
  "calendar",
  "clock",
  "receipt",
  "package",
  "truck",
  "laptop",
  "ticket",
  "bug",
  "book",
  "lightbulb",
  "target",
  "buildings",
  "wrench",
  "chat",
  "chart",
  "flag",
] as const;

export type MenuIcon = (typeof MENU_ICONS)[number];
