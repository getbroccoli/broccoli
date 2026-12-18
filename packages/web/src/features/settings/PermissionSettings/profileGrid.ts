/** The who rows of the grid, by the scope each stands for. */
export type Scope = "self" | "direct_reports" | "all_reports" | "managers" | "all";

/** The actions the grid's columns tick. */
export type RecordAction = "create" | "read" | "update" | "delete" | "act_as";

/** A permission object's id; the catalog names the actions it supports. */
export type PermissionObject = string;

/** The ordinary fields a row's View or Edit reaches: `"*"` for every one, or the named ones. */
export type FieldLimits = readonly string[] | "*";

/** A grant as the editor saves it; the server gives it a key. */
export type ProfileGrant = {
  object: PermissionObject;
  actions: readonly RecordAction[];
  scope: Scope;
  fields?: FieldLimits;
  sensitiveFields?: readonly string[];
  onlyRecords?: Readonly<Record<string, readonly string[]>>;
};

export { otherGrants, restrictedGrants } from "./grantExtras";

/** The field limits of one row: the ordinary fields its Edit reaches, and the sensitive fields its View and Edit reach. */
export type RowFields = {
  edit: FieldLimits;
  sensitiveView: readonly string[];
  sensitiveEdit: readonly string[];
};

/** The sensitive fields' columns: View rides the row's View, Edit its Edit. */
export type SensitiveColumn = "sensitiveView" | "sensitiveEdit";

/** The ticks of one object: for each who-row (a Scope), the actions ticked (columns View=read, Add=create, Edit=update, Delete=delete, Act as=act_as), and its field limits. */
export type Ticks = Partial<Record<Scope, readonly RecordAction[]>> & {
  fields?: Partial<Record<Scope, RowFields>>;
};

/** Every scope, in the order the saved grants name them. */
export const SCOPES: readonly Scope[] = [
  "self",
  "direct_reports",
  "all_reports",
  "managers",
  "all",
];

/** The actions that write fields, by the action each grant carries. */
const FIELD_ACTIONS: readonly RecordAction[] = ["create", "update"];

/** The actions that need no field limit. */
const PLAIN_ACTIONS: readonly RecordAction[] = ["read", "delete", "act_as"];

/** Every action a grant may name. */
export const ACTIONS: readonly RecordAction[] = [...PLAIN_ACTIONS, ...FIELD_ACTIONS];

/** The row's field limits; a row without any reaches every ordinary field. */
export function rowFieldsOf(ticks: Ticks, scope: Scope): RowFields {
  return ticks.fields?.[scope] ?? { edit: "*", sensitiveView: [], sensitiveEdit: [] };
}

/** The row's field limits as its field list shows them: without the row's Edit tick no ordinary field is ticked, and none is saved. */
export function shownFieldsOf(ticks: Ticks, scope: Scope): RowFields {
  const row = rowFieldsOf(ticks, scope);
  return { ...row, edit: (ticks[scope] ?? []).includes("update") ? row.edit : [] };
}

/** Whether the grid offers the row a field list: it has a tick of its own, or a wider row covers one of its columns, so a sensitive field can be added there. */
export function rowOffersFields(ticks: Ticks, scope: Scope): boolean {
  return (
    (ticks[scope] ?? []).length > 0 ||
    ACTIONS.some((action) => isAvailable(scope, action) && isCovered(ticks, scope, action))
  );
}

/** The rows that may cover this one in the same column: Everyone covers every other row and All reports covers Direct reports; a row never covers itself. */
export function coveringScopes(row: Scope): readonly Scope[] {
  return row === "all" ? [] : row === "direct_reports" ? ["all_reports", "all"] : ["all"];
}

/** Whether another row already covers this cell in the same column, reaching every field this one does; a row never covers itself. */
export function isCovered(ticks: Ticks, row: Scope, column: RecordAction): boolean {
  return coveringScopes(row).some(
    (scope) =>
      (ticks[scope] ?? []).includes(column) && reachesEveryField(ticks, scope, row, column),
  );
}

/** Whether the grid offers this cell: nobody is the subject of a record being created, so only Everyone may Add. */
export function isAvailable(row: Scope, column: RecordAction): boolean {
  return column !== "create" || row === "all";
}

/** The draft grants to save: per row, one grant for its ticked available, uncovered View/Delete/Act-as columns (no `fields`, the sensitive ones its View reaches), one for its Edit with the field limits, and one for Add with every field; a row with none gives none. Rows in the order self, direct_reports, all_reports, managers, all. */
export function grantsOf(object: PermissionObject, ticks: Ticks): Omit<ProfileGrant, "key">[] {
  return SCOPES.flatMap((scope) => {
    const row = rowFieldsOf(ticks, scope);
    const uncovered = (ticks[scope] ?? []).filter(
      (action) => isAvailable(scope, action) && !isCovered(ticks, scope, action),
    );
    return [
      plainGrant(
        object,
        scope,
        PLAIN_ACTIONS.filter((action) => uncovered.includes(action)),
        row,
      ),
      editGrant(object, scope, uncovered.includes("update"), row),
      addGrant(object, scope, uncovered.includes("create")),
    ].filter((grant): grant is ProfileGrant => grant !== null);
  });
}

/** The ticks a saved profile's grants on one object show, as the runtime unions them per row; grants on other objects are ignored. */
export function ticksOf(object: PermissionObject, grants: readonly ProfileGrant[]): Ticks {
  const ticks: Ticks = {};
  const fields: Partial<Record<Scope, RowFields>> = {};
  const limits: Partial<Record<Scope, FieldLimits>> = {};
  for (const grant of grants.filter(
    (one) => one.object === object && one.onlyRecords === undefined,
  )) {
    const { scope } = grant;
    ticks[scope] = [...(ticks[scope] ?? []), ...grant.actions];
    const reads = grant.actions.includes("read");
    const writes = grant.actions.includes("update");
    if (!reads && !writes) continue;
    const current = fields[scope];
    // A stored write without limits writes nothing, so it loads as no fields rather than All.
    if (writes) limits[scope] = unionLimits(limits[scope], grant.fields ?? []);
    fields[scope] = {
      edit: writes ? (limits[scope] ?? []) : (current?.edit ?? "*"),
      sensitiveView: reads
        ? union(current?.sensitiveView ?? [], grant.sensitiveFields ?? [])
        : (current?.sensitiveView ?? []),
      sensitiveEdit: writes
        ? union(current?.sensitiveEdit ?? [], grant.sensitiveFields ?? [])
        : (current?.sensitiveEdit ?? []),
    };
  }
  return Object.keys(fields).length > 0 ? { ...ticks, fields } : ticks;
}

/** Whether the row differs from code's: the actions it ticks and the fields it reaches, in any order. */
export function isRowEdited(ticks: Ticks, codeTicks: Ticks, scope: Scope): boolean {
  return rowReach(ticks, scope) !== rowReach(codeTicks, scope);
}

/** The draft with one row back to code's ticks and fields, leaving every other row alone. */
export function resetRow(ticks: Ticks, codeTicks: Ticks, scope: Scope): Ticks {
  const actions = [...(codeTicks[scope] ?? [])];
  return withRowFields({ ...ticks, [scope]: actions }, scope, rowFieldsOf(codeTicks, scope));
}

/** The row's field ticks with one ordinary Edit field ticked or unticked; ticking every field gives `"*"`. */
export function toggleEditField(
  ticks: Ticks,
  scope: Scope,
  field: string,
  checked: boolean,
  ordinaryFields: readonly string[],
): Ticks {
  const row = shownFieldsOf(ticks, scope);
  const current = row.edit === "*" ? [...ordinaryFields] : [...row.edit];
  const edit = checked
    ? current.includes(field)
      ? current
      : [...current, field]
    : current.filter((name) => name !== field);
  const reachedAll =
    ordinaryFields.length > 0 && ordinaryFields.every((name) => edit.includes(name));
  const actions = checked ? withAction(ticks[scope] ?? [], "update") : (ticks[scope] ?? []);
  return withRowFields({ ...ticks, [scope]: actions }, scope, {
    ...row,
    edit: reachedAll ? "*" : edit,
  });
}

/** One sensitive field's View or Edit ticked or unticked; an Edit also ticks its View, an unticked View also unticks its Edit, and each ticks the row's View or Edit it rides on. */
export function toggleSensitiveField(
  ticks: Ticks,
  scope: Scope,
  column: SensitiveColumn,
  field: string,
  checked: boolean,
): Ticks {
  // A sensitive Edit enables the row's Edit, so its ordinary fields start from the shown list; a
  // View does not, so it keeps the row's stored selection instead of the empty one the list shows.
  const row = column === "sensitiveEdit" ? shownFieldsOf(ticks, scope) : rowFieldsOf(ticks, scope);
  if (column === "sensitiveEdit") {
    const actions = checked
      ? withAction(withAction(ticks[scope] ?? [], "read"), "update")
      : (ticks[scope] ?? []);
    const next = checked
      ? {
          ...row,
          sensitiveView: union(row.sensitiveView, [field]),
          sensitiveEdit: union(row.sensitiveEdit, [field]),
        }
      : { ...row, sensitiveEdit: row.sensitiveEdit.filter((name) => name !== field) };
    return withRowFields({ ...ticks, [scope]: actions }, scope, next);
  }
  const actions = checked ? withAction(ticks[scope] ?? [], "read") : (ticks[scope] ?? []);
  const next = checked
    ? { ...row, sensitiveView: union(row.sensitiveView, [field]) }
    : {
        ...row,
        sensitiveView: row.sensitiveView.filter((name) => name !== field),
        sensitiveEdit: row.sensitiveEdit.filter((name) => name !== field),
      };
  return withRowFields({ ...ticks, [scope]: actions }, scope, next);
}

/** The row's field ticks with the action's sensitive ticks cleared, as unticking the row's View or Edit does. */
export function clearSensitiveFields(ticks: Ticks, scope: Scope, action: RecordAction): Ticks {
  const row = ticks.fields?.[scope];
  if (!row || (action !== "read" && action !== "update")) return ticks;
  const next =
    action === "read"
      ? { ...row, sensitiveView: [], sensitiveEdit: [] }
      : { ...row, sensitiveEdit: [] };
  return withRowFields(ticks, scope, next);
}

function unionLimits(before: FieldLimits | undefined, after: FieldLimits): FieldLimits {
  if (before === "*" || after === "*") return "*";
  return union(before ?? [], after);
}

function plainGrant(
  object: PermissionObject,
  scope: Scope,
  actions: readonly RecordAction[],
  row: RowFields,
): ProfileGrant | null {
  if (actions.length === 0) return null;
  const sensitiveFields = actions.includes("read") ? row.sensitiveView : [];
  return {
    object,
    actions,
    scope,
    ...(sensitiveFields.length > 0 && { sensitiveFields }),
  };
}

function editGrant(
  object: PermissionObject,
  scope: Scope,
  update: boolean,
  row: RowFields,
): ProfileGrant | null {
  if (!update) return null;
  // Whoever writes a sensitive field reads it too, so the grant lists read beside update.
  const actions: readonly RecordAction[] =
    row.sensitiveEdit.length > 0 ? ["read", "update"] : ["update"];
  return {
    object,
    actions,
    scope,
    fields: row.edit,
    ...(row.sensitiveEdit.length > 0 && { sensitiveFields: row.sensitiveEdit }),
  };
}

function addGrant(object: PermissionObject, scope: Scope, create: boolean): ProfileGrant | null {
  if (!create) return null;
  return { object, actions: ["create"], scope, fields: "*" };
}

function withRowFields(ticks: Ticks, scope: Scope, row: RowFields): Ticks {
  return { ...ticks, fields: { ...ticks.fields, [scope]: row } };
}

function withAction(
  actions: readonly RecordAction[],
  action: RecordAction,
): readonly RecordAction[] {
  return actions.includes(action) ? actions : [...actions, action];
}

function union(before: readonly string[], after: readonly string[]): string[] {
  return [...new Set([...before, ...after])];
}

/** One row as comparable text: its actions and the fields it reaches, with every order ignored. */
function rowReach(ticks: Ticks, scope: Scope): string {
  const row = rowFieldsOf(ticks, scope);
  return JSON.stringify({
    actions: [...(ticks[scope] ?? [])].toSorted(),
    edit: row.edit === "*" ? "*" : [...row.edit].toSorted(),
    sensitiveView: [...row.sensitiveView].toSorted(),
    sensitiveEdit: [...row.sensitiveEdit].toSorted(),
  });
}

function reachesEveryField(
  ticks: Ticks,
  covering: Scope,
  row: Scope,
  column: RecordAction,
): boolean {
  const covers = rowFieldsOf(ticks, covering);
  const covered = rowFieldsOf(ticks, row);
  if (column === "read") {
    const reached = new Set(covers.sensitiveView);
    return covered.sensitiveView.every((field) => reached.has(field));
  }
  if (column !== "update") return true;
  const sensitive = new Set(covers.sensitiveEdit);
  return (
    reachesFields(covers.edit, covered.edit) &&
    covered.sensitiveEdit.every((field) => sensitive.has(field))
  );
}

function reachesFields(covering: FieldLimits, covered: FieldLimits): boolean {
  if (covering === "*") return true;
  if (covered === "*") return false;
  const reached = new Set(covering);
  return covered.every((field) => reached.has(field));
}
