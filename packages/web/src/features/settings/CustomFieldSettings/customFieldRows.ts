/** Who added a field: Broccoli's built-in fields, a module, or an admin in Settings. */
export type CustomFieldAddedBy =
  { kind: "builtIn" } | { kind: "settings" } | { kind: "module"; module: string };

/** One row of the A–Z field list. */
export type CustomFieldRow = {
  id: string;
  label: string;
  addedBy: CustomFieldAddedBy;
  inactive: boolean;
};

type RecordFields = {
  builtInFields: readonly { name: string; label: string }[];
  fields: readonly {
    id: string;
    module: string;
    label: string;
    active: boolean;
    addedInSettings: boolean;
  }[];
};

/** The built-in, module and Settings fields of a record as one list from A to Z, ignoring case. */
export function customFieldRows(
  record: RecordFields,
  options: { hideBuiltIn: boolean },
): CustomFieldRow[] {
  const builtIn: CustomFieldRow[] = options.hideBuiltIn
    ? []
    : record.builtInFields.map(({ name, label }) => ({
        id: name,
        label,
        addedBy: { kind: "builtIn" },
        inactive: false,
      }));
  const custom: CustomFieldRow[] = record.fields.map((field) => ({
    id: field.id,
    label: field.label,
    addedBy: field.addedInSettings
      ? { kind: "settings" }
      : { kind: "module", module: field.module },
    inactive: !field.active,
  }));
  return [...builtIn, ...custom].sort(byLabel);
}

function byLabel(left: CustomFieldRow, right: CustomFieldRow): number {
  const first = left.label.toLowerCase();
  const second = right.label.toLowerCase();
  if (first === second) return 0;
  return first < second ? -1 : 1;
}
