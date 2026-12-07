/** The who rows of the grid, by the scope each stands for. */
export type Scope = "self" | "direct_reports" | "all_reports" | "managers" | "all";

/** The actions the grid's columns tick. */
export type RecordAction = "create" | "read" | "update" | "delete" | "act_as";

/** A permission object's id; the catalog names the actions it supports. */
export type PermissionObject = string;

/** A grant as the editor saves it; the server gives it a key. */
export type ProfileGrant = {
  object: PermissionObject;
  actions: readonly RecordAction[];
  scope: Scope;
  fields?: readonly string[] | "*";
};

/** The ticks of one object: for each who-row (a Scope), the actions ticked (columns View=read, Add=create, Edit=update, Delete=delete, Act as=act_as). */
export type Ticks = Partial<Record<Scope, readonly RecordAction[]>>;

/** Every scope, in the order the saved grants name them. */
export const SCOPES: readonly Scope[] = [
  "self",
  "direct_reports",
  "all_reports",
  "managers",
  "all",
];

/** The actions that change fields, so their grant names every editable field. */
const FIELD_ACTIONS: readonly RecordAction[] = ["create", "update"];

/** The actions that need no field limit. */
const PLAIN_ACTIONS: readonly RecordAction[] = ["read", "delete", "act_as"];

/** Every action a grant may name. */
export const ACTIONS: readonly RecordAction[] = [...PLAIN_ACTIONS, ...FIELD_ACTIONS];

/** Whether another row already covers this cell in the same column: `all` covers every other row, `all_reports` covers `direct_reports`; a row never covers itself, and a covering cell must itself be ticked. */
export function isCovered(ticks: Ticks, row: Scope, column: RecordAction): boolean {
  const ticked = (scope: Scope) => (ticks[scope] ?? []).includes(column);
  if (row !== "all" && ticked("all")) return true;
  return row === "direct_reports" && ticked("all_reports");
}

/** Whether the grid offers this cell: nobody is the subject of a record being created, so only Everyone may Add. */
export function isAvailable(row: Scope, column: RecordAction): boolean {
  return column !== "create" || row === "all";
}

/** The draft grants to save: per row, one grant for its ticked available, uncovered View/Delete/Act-as columns (no `fields`) and one for its ticked available, uncovered Add/Edit columns (`fields: "*"`); a row with none gives none. Rows in the order self, direct_reports, all_reports, managers, all. */
export function grantsOf(object: PermissionObject, ticks: Ticks): Omit<ProfileGrant, "key">[] {
  return SCOPES.flatMap((scope) => {
    const uncovered = (ticks[scope] ?? []).filter(
      (action) => isAvailable(scope, action) && !isCovered(ticks, scope, action),
    );
    return [
      grantOf(
        object,
        scope,
        PLAIN_ACTIONS.filter((action) => uncovered.includes(action)),
      ),
      grantOf(
        object,
        scope,
        FIELD_ACTIONS.filter((action) => uncovered.includes(action)),
        "*",
      ),
    ].filter((grant): grant is ProfileGrant => grant !== null);
  });
}

/** The ticks a saved profile's grants on one object show; grants on other objects are ignored. */
export function ticksOf(object: PermissionObject, grants: readonly ProfileGrant[]): Ticks {
  const ticks: Ticks = {};
  for (const grant of grants.filter((one) => one.object === object)) {
    ticks[grant.scope] = [...(ticks[grant.scope] ?? []), ...grant.actions];
  }
  return ticks;
}

function grantOf(
  object: PermissionObject,
  scope: Scope,
  actions: readonly RecordAction[],
  fields?: "*",
): ProfileGrant | null {
  if (actions.length === 0) return null;
  return { object, actions, scope, ...(fields && { fields }) };
}
