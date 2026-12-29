import type { ListRecordType } from "../listField";

type MenuType = Pick<ListRecordType, "canImport"> | undefined;

/**
 * Whether a list without views, toolbar or filter bar shows its "…" menu: Import is worth it on
 * an empty list, Export CSV only once there are rows to export.
 */
export function plainListMenuShows(
  type: MenuType,
  refused: boolean | undefined,
  empty: boolean,
): boolean {
  return Boolean(type?.canImport) || (Boolean(type) && !refused && !empty);
}
