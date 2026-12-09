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
type TestCell = {
  granted: boolean;
  covered: boolean;
  via: string[];
};

/** One object's read-only grid, whether any active held profile ticks anything on it, and the rows Hide no access keeps. */
export type TestObject = {
  object: PermissionObject;
  reached: boolean;
  rows: Partial<Record<Scope, TestRow>>;
  shown: Scope[];
};

/** One row of the read-only grid: the cells a held profile grants or a wider row covers, the field limits the union gives it, and the lines under the grid. */
export type TestRow = {
  cells: Partial<Record<RecordAction, TestCell>>;
  fields: RowFields;
  limits: TestLimit[];
};

/** A field-limit line under the grid: an Edit's fields, sensitive fields a View names, or an own Add that is a request; with the profiles whose own grant on the row gives it. */
export type TestLimit = { kind: "edit" | "sensitiveView" | "request"; via: string[] };

/** A catalog object: the actions it supports and its fields. */
type CatalogObject = {
  object: PermissionObject;
  actions: readonly string[];
  fields: readonly unknown[];
};

/** One operation the tab lists: the profiles that give it, empty when nobody does. */
export type TestOperation = { key: string; via: string[] };

/**
 * Joins the profiles a person holds into the read-only grids: a tick for a grant, a grey tick under a
 * wider row, and the profiles each cell comes through; an inactive profile gives nothing. Operations
 * follow the catalog's order, then any a profile gives that it no longer offers.
 */
export function testGrid(
  held: readonly HeldProfile[],
  objects: readonly CatalogObject[],
  catalog: readonly string[] = [],
): { objects: TestObject[]; operations: TestOperation[] } {
  const active = held.filter((profile) => profile.active);
  return {
    objects: objects.map((entry) => objectTest(active, entry)),
    operations: operationsOf(active, catalog),
  };
}

function objectTest(held: readonly HeldProfile[], entry: CatalogObject): TestObject {
  const { object } = entry;
  const union = ticksOf(
    object,
    held.flatMap((profile) => profile.grants),
  );
  const profiles = held.map((profile) => ({
    label: profile.label,
    ticks: ticksOf(object, profile.grants),
  }));
  const rows: TestObject["rows"] = {};
  for (const scope of SCOPES) {
    rows[scope] = rowTest(union, scope, profiles, entry.fields.length > 0);
  }
  return {
    object,
    reached: SCOPES.some((scope) => (union[scope] ?? []).length > 0),
    rows,
    shown: shownRows(rows, entry),
  };
}

/** The rows with a tick or a grey tick; once Everyone ticks every action the object supports, only the rows with a tick it doesn't cover. */
function shownRows(rows: TestObject["rows"], entry: CatalogObject): Scope[] {
  const everyone = rows.all?.cells ?? {};
  const everything =
    entry.actions.length > 0 &&
    entry.actions.every((action) => everyone[action as RecordAction]?.granted === true);
  return SCOPES.filter((scope) =>
    Object.values(rows[scope]?.cells ?? {}).some((cell) => !everything || !cell.covered),
  );
}

function rowTest(
  ticks: Ticks,
  scope: Scope,
  profiles: readonly { label: string; ticks: Ticks }[],
  hasFields: boolean,
): TestRow {
  const cells: Partial<Record<RecordAction, TestCell>> = {};
  for (const action of ACTIONS) {
    const granted = (ticks[scope] ?? []).includes(action);
    // An empty cell is reached through any wider row, whatever fields that row is limited to.
    const covered = granted
      ? isCovered(ticks, scope, action)
      : coveringScopes(scope).some((row) => (ticks[row] ?? []).includes(action));
    if (!granted && !covered) continue;
    cells[action] = {
      granted,
      covered,
      via: profiles.filter((one) => gives(one.ticks, scope, action)).map(({ label }) => label),
    };
  }
  const fields = rowFieldsOf(ticks, scope);
  return { cells, fields, limits: limitsOf(cells, fields, scope, profiles, hasFields) };
}

/** The row's field-limit lines: a Self Add that is a request, an Edit's fields, and sensitive fields only a View names. */
function limitsOf(
  cells: TestRow["cells"],
  fields: RowFields,
  scope: Scope,
  profiles: readonly { label: string; ticks: Ticks }[],
  hasFields: boolean,
): TestLimit[] {
  const own = (action: RecordAction) =>
    profiles.filter((one) => (one.ticks[scope] ?? []).includes(action)).map(({ label }) => label);
  const edits = hasFields && cells.update?.granted === true;
  const editSensitive = edits ? fields.sensitiveEdit : [];
  const viewOnly = fields.sensitiveView.some((field) => !editSensitive.includes(field));
  return [
    ...(scope === "self" && cells.create?.granted && !cells.create.covered
      ? [{ kind: "request" as const, via: own("create") }]
      : []),
    ...(edits ? [{ kind: "edit" as const, via: own("update") }] : []),
    ...(hasFields && cells.read?.granted && viewOnly
      ? [{ kind: "sensitiveView" as const, via: own("read") }]
      : []),
  ];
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
