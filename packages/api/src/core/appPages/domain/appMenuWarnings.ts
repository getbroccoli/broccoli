import { isStaticAppPagePath, moduleIdSchema } from "../../../utils";
import type { AppMenuEntry } from "./appMenu";

type MenuEntry = Pick<AppMenuEntry, "label" | "icon" | "moduleId" | "path">;

/** A start warning about the candidate's combined app menu, named by fixed values only. */
export type AppMenuWarningCode =
  "APP_MENU_ICON_MISSING" | "APP_MENU_LABEL_REPEATED" | "APP_MENU_ICON_REPEATED";

/** One thing a preview's start tells its agent about the app menu it runs; never a refusal. */
export interface AppMenuWarning {
  code: AppMenuWarningCode;
  moduleId: string;
  path: string;
}

/** The most warnings a start report carries. */
const MAX_WARNINGS = 10;

/**
 * What a preview's start should report of its combined app menu, in menu order: every entry whose
 * label or icon another entry repeats, and each entry without an icon. An entry whose identifiers
 * aren't as checked at startup is left out, so it names nothing unsafe.
 */
export function appMenuWarnings(entries: readonly MenuEntry[]): AppMenuWarning[] {
  const reported = entries.flatMap((entry) => reportedEntryOf(entry) ?? []);
  const labels = countsOf(reported.map(({ label }) => label));
  const icons = countsOf(reported.flatMap(({ icon }) => (icon ? [icon] : [])));
  const warnings: AppMenuWarning[] = [];
  for (const { label, icon, moduleId, path } of reported) {
    if (warnings.length >= MAX_WARNINGS) break;
    if (labels.get(label)! > 1) warnings.push({ code: "APP_MENU_LABEL_REPEATED", moduleId, path });
    const iconWarning = iconWarningOf(icon, icons);
    if (iconWarning) warnings.push({ code: iconWarning, moduleId, path });
  }
  return warnings.slice(0, MAX_WARNINGS);
}

function reportedEntryOf(entry: MenuEntry) {
  const moduleId = moduleIdSchema.safeParse(entry.moduleId);
  if (!moduleId.success) return null;
  if (!isStaticAppPagePath(entry.path)) return null;
  return {
    label: entry.label.trim().replace(/\s+/g, " ").toLowerCase(),
    icon: entry.icon ?? null,
    moduleId: moduleId.data,
    path: entry.path,
  };
}

/** Each value's occurrences, so a value on two entries warns both. */
function countsOf(values: readonly string[]): Map<string, number> {
  const counts = new Map<string, number>();
  for (const value of values) counts.set(value, (counts.get(value) ?? 0) + 1);
  return counts;
}

/** The icon's warning, if any. */
function iconWarningOf(
  icon: string | null,
  icons: ReadonlyMap<string, number>,
): AppMenuWarningCode | null {
  if (icon === null) return "APP_MENU_ICON_MISSING";
  return icons.get(icon)! > 1 ? "APP_MENU_ICON_REPEATED" : null;
}
