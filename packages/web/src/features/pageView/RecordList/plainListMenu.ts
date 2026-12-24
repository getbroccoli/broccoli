import type { ListRecordType } from "../listField";

type MenuType = Pick<ListRecordType, "canImport"> | undefined;

/** Whether a list shows Export CSV: its record type is known and the viewer was not refused. */
export function canExportOf(type: MenuType, refused: boolean | undefined) {
  return Boolean(type) && !refused;
}

/**
 * Whether a list without views, toolbar or filter bar shows its "…" menu: Import is worth it on
 * an empty list, Export CSV only once there are rows to export.
 */
export function plainListMenuShows(
  type: MenuType,
  refused: boolean | undefined,
  empty: boolean,
): boolean {
  return Boolean(type?.canImport) || (canExportOf(type, refused) && !empty);
}
