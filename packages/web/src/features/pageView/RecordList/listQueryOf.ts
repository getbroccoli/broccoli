export { listQueryOf, hasFilterBar, type ListSearch } from "@getbroccoli/web-sdk/pages";

/** The membership a list's total belongs to: its record type and resolved view, filter and chip conditions. */
export function totalMembershipOf(
  recordType: string,
  filter: readonly unknown[],
  search?: string,
): string {
  return JSON.stringify([recordType, filter, search ?? null]);
}

/**
 * The columns after the Columns menu hides or shows one: hidden ones leave the order as it is, a
 * shown one goes last. Undefined when they are the view's defaults, which the address leaves out.
 */
export function toggledColumns(
  columns: readonly string[],
  name: string,
  defaultColumns: readonly string[],
): string[] | undefined {
  const next = columns.includes(name)
    ? columns.filter((column) => column !== name)
    : [...columns, name];
  const isDefault =
    next.length === defaultColumns.length &&
    next.every((column, at) => column === defaultColumns[at]);
  return isDefault ? undefined : next;
}
