import {
  isCovered,
  type RowFields,
  rowFieldsOf,
  SCOPES,
  type Scope,
  type Ticks,
} from "./profileGrid";

/** Whether a profile sees and edits one sensitive field; the drawer ticks these per profile. */
export type SensitiveFieldChoice = { view: boolean; edit: boolean };

/** The field's choice: View when any row's View names it, Edit when any row's Edit does. */
export function sensitiveFieldChoiceOf(ticks: Ticks, fieldId: string): SensitiveFieldChoice {
  const rows = SCOPES.map((scope) => rowFieldsOf(ticks, scope));
  return {
    view: rows.some((row) => row.sensitiveView.includes(fieldId)),
    edit: rows.some((row) => row.sensitiveEdit.includes(fieldId)),
  };
}

/**
 * The ticks with the field named where the choice reaches: View on every viewing row, Edit on
 * every row that edits. View off takes Edit off too, so a field is never edited unseen.
 */
export function withSensitiveFieldChoice(
  ticks: Ticks,
  fieldId: string,
  choice: SensitiveFieldChoice,
): Ticks {
  const cleared = withoutField(ticks, fieldId);
  if (!choice.view) return cleared;
  const viewed = SCOPES.filter((scope) => viewsObject(cleared, scope)).reduce(
    (next, scope) =>
      withNames(next, scope, named(rowFieldsOf(next, scope).sensitiveView, fieldId), "view"),
    cleared,
  );
  if (!choice.edit) return viewed;
  return SCOPES.filter((scope) => (viewed[scope] ?? []).includes("update")).reduce(
    (next, scope) =>
      withNames(next, scope, named(rowFieldsOf(next, scope).sensitiveEdit, fieldId), "edit"),
    viewed,
  );
}

/** Whether the grid offers the field a choice: some row views the object, its own tick or covered. */
export function offersSensitiveFieldChoice(ticks: Ticks): boolean {
  return SCOPES.some((scope) => viewsObject(ticks, scope));
}

/** Whether the row views the object, through its own tick or a row that covers it. */
function viewsObject(ticks: Ticks, scope: Scope): boolean {
  return (ticks[scope] ?? []).includes("read") || isCovered(ticks, scope, "read");
}

/** The ticks with the field taken out of every row's View and Edit. */
function withoutField(ticks: Ticks, fieldId: string): Ticks {
  const fields: Partial<Record<Scope, RowFields>> = {};
  for (const [scope, row] of Object.entries(ticks.fields ?? {}) as [Scope, RowFields][]) {
    fields[scope] = {
      ...row,
      sensitiveView: row.sensitiveView.filter((name) => name !== fieldId),
      sensitiveEdit: row.sensitiveEdit.filter((name) => name !== fieldId),
    };
  }
  return { ...ticks, fields };
}

/** The ticks with one row's View or Edit naming the field, keeping its other limits. */
function withNames(
  ticks: Ticks,
  scope: Scope,
  fields: readonly string[],
  column: "view" | "edit",
): Ticks {
  const row = rowFieldsOf(ticks, scope);
  return {
    ...ticks,
    fields: {
      ...ticks.fields,
      [scope]:
        column === "view" ? { ...row, sensitiveView: fields } : { ...row, sensitiveEdit: fields },
    },
  };
}

/** The row's fields with the field named once. */
function named(fields: readonly string[], fieldId: string): readonly string[] {
  return fields.includes(fieldId) ? fields : [...fields, fieldId];
}
