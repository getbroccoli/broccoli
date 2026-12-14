/** Why a module is off. */
export const MODULE_OFF_CAUSES = ["turned_off_by_admin", "stopped_working"] as const;
export type ModuleOffCause = (typeof MODULE_OFF_CAUSES)[number];

/** Why a module stopped working, as a start records it. */
export const MODULE_STOP_REASONS_STORED = [
  "package_refused",
  "sdk_range_unmet",
  "migration_failed",
  "start_failed",
] as const;
/** `dependency_off` is never stored: a start works it out from the modules that are off. */
export type ModuleStopReason = (typeof MODULE_STOP_REASONS_STORED)[number] | "dependency_off";

export type ModuleOrigin = "built_in_module" | "agent_built_module";

/** An optional module this instance could run: built into the image, or published to live. */
export interface CatalogueModule {
  moduleId: string;
  origin: ModuleOrigin;
  dependsOn: readonly string[];
}

/** A stored off row. */
export interface ModuleOffRow {
  moduleId: string;
  cause: ModuleOffCause;
  reason: Exclude<ModuleStopReason, "dependency_off"> | null;
  digest: string | null;
  release: string | null;
  detail: string | null;
  offAt: Date;
  notifiedAt: Date | null;
}

/** A module's name in words, from its id: `timeOff` is "Time off", `acme.leaveReports` "Leave reports". */
export function moduleNameOf(moduleId: string): string {
  const words = moduleId
    .slice(moduleId.lastIndexOf(".") + 1)
    .replace(/([a-z0-9])([A-Z])/g, "$1 $2")
    .toLowerCase();
  return words.charAt(0).toUpperCase() + words.slice(1);
}

/**
 * The catalogue modules that are off, by id: those with a row, then, until nothing changes, those
 * that need an off one, each with the module it needs.
 */
export function modulesOffOf(
  catalogue: readonly CatalogueModule[],
  rows: ReadonlyMap<string, ModuleOffRow>,
): Map<string, { row: ModuleOffRow } | { neededModuleId: string }> {
  const off = new Map<string, { row: ModuleOffRow } | { neededModuleId: string }>();
  for (const row of rows.values()) off.set(row.moduleId, { row });
  let changed = true;
  while (changed) {
    changed = false;
    for (const { moduleId, dependsOn } of catalogue) {
      const needed = off.has(moduleId) ? undefined : dependsOn.find((id) => off.has(id));
      if (needed === undefined) continue;
      off.set(moduleId, { neededModuleId: needed });
      changed = true;
    }
  }
  return off;
}
