import {
  ACTIONS,
  coveringScopes,
  isCovered,
  type PermissionObject,
  type ProfileGrant,
  type RecordAction,
  rowFieldsOf,
  type RowFields,
  SCOPES,
  type Scope,
  type Ticks,
  ticksOf,
} from "../profileGrid";

/** A profile a person holds: its label, whether it is active, and the grants and operations it gives. */
export type HeldProfile = {
  label: string;
  active: boolean;
  grants: readonly ProfileGrant[];
  operations: readonly string[];
};

/** One cell of the read-only grid: a tick of its own, a grey tick under a covering row, and the profiles it comes through. */
export type TestCell = {
  granted: boolean;
  covered: boolean;
  via: string[];
};

/** One object's read-only grid, and whether any active held profile ticks anything on it. */
export type TestObject = {
  object: PermissionObject;
  reached: boolean;
  rows: Partial<Record<Scope, TestRow>>;
};

/** One row of the read-only grid: the cells a held profile grants or a wider row covers, and the field limits the union gives it. */
export type TestRow = {
  cells: Partial<Record<RecordAction, TestCell>>;
  fields: RowFields;
};

/** One operation the tab lists: the profiles that give it, empty when nobody does. */
export type TestOperation = { key: string; via: string[] };

/**
 * Joins the profiles a person holds into the read-only grids: a tick for a grant, a grey tick under
 * a wider row, and the profiles each cell comes through. An inactive profile gives nothing, as at
 * runtime. Operations follow the catalog's order, then any a profile gives that it no longer
 * offers; one nobody gives has no profile.
 */
export function testGrid(
  held: readonly HeldProfile[],
  objects: readonly { object: PermissionObject }[],
  catalog: readonly string[] = [],
): { objects: TestObject[]; operations: TestOperation[] } {
  const active = held.filter((profile) => profile.active);
  return {
    objects: objects.map(({ object }) => objectTest(active, object)),
    operations: operationsOf(active, catalog),
  };
}

function objectTest(held: readonly HeldProfile[], object: PermissionObject): TestObject {
  const union = ticksOf(
    object,
    held.flatMap((profile) => profile.grants),
  );
  const profiles = held.map((profile) => ({
    label: profile.label,
    ticks: ticksOf(object, profile.grants),
  }));
  const rows: TestObject["rows"] = {};
  for (const scope of SCOPES) rows[scope] = rowTest(union, scope, profiles);
  return {
    object,
    reached: SCOPES.some((scope) => (union[scope] ?? []).length > 0),
    rows,
  };
}

function rowTest(
  ticks: Ticks,
  scope: Scope,
  profiles: readonly { label: string; ticks: Ticks }[],
): TestRow {
  const cells: Partial<Record<RecordAction, TestCell>> = {};
  for (const action of ACTIONS) {
    const granted = (ticks[scope] ?? []).includes(action);
    const covered = isCovered(ticks, scope, action);
    if (!granted && !covered) continue;
    cells[action] = {
      granted,
      covered,
      via: profiles.filter((one) => gives(one.ticks, scope, action)).map(({ label }) => label),
    };
  }
  return { cells, fields: rowFieldsOf(ticks, scope) };
}

/** Whether a profile's own grants give this cell: on its row itself, or on a wider row that covers it. */
function gives(ticks: Ticks, scope: Scope, action: RecordAction): boolean {
  return [scope, ...coveringScopes(scope)].some((row) => (ticks[row] ?? []).includes(action));
}

function operationsOf(held: readonly HeldProfile[], catalog: readonly string[]): TestOperation[] {
  const given = new Map<string, string[]>();
  for (const profile of held) {
    for (const key of profile.operations) {
      const via = given.get(key);
      if (via) via.push(profile.label);
      else given.set(key, [profile.label]);
    }
  }
  const keys = [...catalog, ...[...given.keys()].filter((key) => !catalog.includes(key))];
  return keys.map((key) => ({ key, via: given.get(key) ?? [] }));
}
