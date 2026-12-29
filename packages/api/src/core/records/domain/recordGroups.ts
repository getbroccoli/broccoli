import type { FieldDescription, RecordGroup } from "@getbroccoli/sdk/records";

/** A group as screens show it: its value and count, and a person group's name. */
export interface RecordGroupRow extends RecordGroup {
  label: string | null;
}

/**
 * The groups in the order a grouped list shows them: a choice's in its options' order, true before
 * false, people by name, and the records without a value last.
 */
export function orderedGroups(
  field: FieldDescription,
  groups: readonly RecordGroup[],
  names: ReadonlyMap<string, string>,
): RecordGroupRow[] {
  const options = field.options?.map(({ id }) => id) ?? [];
  const rankOf = ({ value }: RecordGroup) => {
    if (field.kind === "boolean") return value ? 0 : 1;
    const position = options.indexOf(String(value));
    return position === -1 ? options.length : position;
  };
  const rows = groups.map((group) => ({
    ...group,
    label:
      field.kind === "person" && group.value !== null
        ? (names.get(String(group.value)) ?? null)
        : null,
  }));
  return rows.sort(
    (a, b) =>
      Number(a.value === null) - Number(b.value === null) ||
      rankOf(a) - rankOf(b) ||
      (a.label ?? String(a.value)).localeCompare(b.label ?? String(b.value)),
  );
}
