import {
  coveringScopes,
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
 * The ticks with the field named where the choice reaches: View on every viewing row only while
 * no row names it yet, Edit on the editing rows that already read it, whose View name it folds
 * into that Edit. A kept View adds no row, so a choice never widens the reach a profile already
 * has. View off takes Edit off too.
 */
export function withSensitiveFieldChoice(
  ticks: Ticks,
  fieldId: string,
  choice: SensitiveFieldChoice,
): Ticks {
  const held = sensitiveFieldChoiceOf(ticks, fieldId);
  if (!choice.view) return withoutField(ticks, fieldId);
  const viewed = held.view ? ticks : withView(ticks, fieldId);
  if (choice.edit === held.edit) return viewed;
  if (!choice.edit) return withoutEdit(viewed, fieldId);
  return SCOPES.filter((scope) => (viewed[scope] ?? []).includes("update"))
    .filter((scope) => readsField(viewed, scope, fieldId))
    .reduce((next, scope) => withEdit(next, scope, fieldId), viewed);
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

/** The ticks with the field named in View on every row that views the object. */
function withView(ticks: Ticks, fieldId: string): Ticks {
  return SCOPES.filter((scope) => viewsObject(ticks, scope)).reduce((next, scope) => {
    const row = rowFieldsOf(next, scope);
    return {
      ...next,
      fields: {
        ...next.fields,
        [scope]: { ...row, sensitiveView: named(row.sensitiveView, fieldId) },
      },
    };
  }, ticks);
}

/** The ticks with the field taken out of every row's Edit, keeping its View. */
function withoutEdit(ticks: Ticks, fieldId: string): Ticks {
  const fields: Partial<Record<Scope, RowFields>> = {};
  for (const [scope, row] of Object.entries(ticks.fields ?? {}) as [Scope, RowFields][]) {
    fields[scope] = { ...row, sensitiveEdit: row.sensitiveEdit.filter((name) => name !== fieldId) };
  }
  return { ...ticks, fields };
}

/**
 * The ticks with one row's Edit naming the field; the row's Edit grant reads the field too, so its
 * View needs no name of its own.
 */
function withEdit(ticks: Ticks, scope: Scope, fieldId: string): Ticks {
  const row = rowFieldsOf(ticks, scope);
  return {
    ...ticks,
    fields: {
      ...ticks.fields,
      [scope]: {
        ...row,
        sensitiveView: row.sensitiveView.filter((name) => name !== fieldId),
        sensitiveEdit: named(row.sensitiveEdit, fieldId),
      },
    },
  };
}

/**
 * Whether the row reads the field: its own View names it, or a wider row's does, so the row's
 * Edit reaches no one the named View does not.
 */
function readsField(ticks: Ticks, scope: Scope, fieldId: string): boolean {
  return [scope, ...coveringScopes(scope)].some((row) =>
    rowFieldsOf(ticks, row).sensitiveView.includes(fieldId),
  );
}

/** The row's fields with the field named once. */
function named(fields: readonly string[], fieldId: string): readonly string[] {
  return fields.includes(fieldId) ? fields : [...fields, fieldId];
}
