import type { Grant, RecordAction, Scope } from "@getbroccoli/sdk/security";

import { mayGrantAtScope, type PermissionCatalog, type StoredGrant } from "./customGrants";

/** A grant the editor submitted, or a built-in save stores as a copy, before it gets a key. */
export type DraftGrant = Omit<StoredGrant, "key">;

/** What a stored built-in row holds: the code grant keys it drops and the copies it adds. */
export interface StoredBuiltInChanges {
  removed: readonly string[];
  added: readonly StoredGrant[];
}

/** The changes a built-in save stores: the code grant keys it drops and the copies it adds. */
export interface BuiltInChanges {
  removed: string[];
  added: DraftGrant[];
}

/** A row of the editor: an object at one scope, with code's grants and the submitted ones. */
interface Row {
  object: string;
  scope: Scope;
  code: Grant[];
  submitted: DraftGrant[];
}

/**
 * Code's grants with the stored row applied: the keys it removes are dropped, and its added copies
 * follow code's grants. A removed key no release ships anymore changes nothing.
 */
export function effectiveGrants(
  codeGrants: readonly Grant[],
  { removed, added }: StoredBuiltInChanges,
): Grant[] {
  const dropped = new Set(removed);
  return [...codeGrants.filter(({ key }) => !dropped.has(key)), ...(added as readonly Grant[])];
}

/**
 * What a built-in save stores for `submitted`: per row, the code grants it removes and the copies
 * it adds. A row that reaches what code's grants reach stores nothing, and a code grant's actions
 * the editor does not offer stay as a copy, so a save never drops a hidden grant.
 */
export function builtInChanges(
  codeGrants: readonly Grant[],
  submitted: readonly DraftGrant[],
  catalog: PermissionCatalog,
): BuiltInChanges {
  const removed: string[] = [];
  const added: DraftGrant[] = [];
  for (const row of rowsOf(codeGrants, submitted)) {
    const offered = offeredActions(catalog, row);
    if (offered.length === 0 || sameReach(row, offered)) continue;
    const removedGrants = row.code
      .filter((grant) => grant.actions.some((action) => offered.includes(action)))
      .toSorted((left, right) => left.key.localeCompare(right.key));
    removed.push(...removedGrants.map(({ key }) => key));
    const replaces = removedGrants[0]?.key;
    for (const grant of row.submitted) added.push(copyOf(grant, replaces));
    if (replaces === undefined) continue;
    for (const grant of removedGrants) {
      const hidden = grant.actions.filter((action) => !offered.includes(action));
      if (hidden.length > 0) added.push(hiddenCopyOf(grant, hidden, replaces));
    }
  }
  return { removed, added };
}

/** The rows of code's and the submitted grants, by object and scope. */
function rowsOf(codeGrants: readonly Grant[], submitted: readonly DraftGrant[]): Row[] {
  const rows = new Map<string, Row>();
  const rowOf = (object: string, scope: Scope) => {
    const key = JSON.stringify([object, scope]);
    const known = rows.get(key);
    if (known) return known;
    const row: Row = { object, scope, code: [], submitted: [] };
    rows.set(key, row);
    return row;
  };
  for (const grant of codeGrants) rowOf(grant.object, grant.scope).code.push(grant);
  for (const grant of submitted) rowOf(grant.object, grant.scope).submitted.push(grant);
  return [...rows.values()];
}

/** The actions the editor offers in a row: the catalog's, but never adding outside Everyone. */
function offeredActions(catalog: PermissionCatalog, { object, scope }: Row): RecordAction[] {
  return (catalog[object]?.actions ?? []).filter((action) => mayGrantAtScope(action, scope));
}

/** Whether the submitted grants reach everything code's grants reach on the row, for every offered action. */
function sameReach(row: Row, offered: readonly RecordAction[]): boolean {
  return offered.every(
    (action) =>
      reachOf(row.code, row.object, row.scope, action) ===
      reachOf(row.submitted, row.object, row.scope, action),
  );
}

/**
 * What the grants give one action on one row, as one comparable string: their fields and sensitive
 * fields unioned the way the runtime does, with grant grouping and order never mattering.
 */
function reachOf(
  grants: readonly (Grant | DraftGrant)[],
  object: string,
  scope: Scope,
  action: RecordAction,
): string {
  const writes = action === "create" || action === "update";
  const reads = action === "read" || action === "update";
  return JSON.stringify({
    object,
    action,
    scope,
    granted: grants.some((grant) => grant.actions.includes(action)),
    ...(writes ? { fields: fieldsOf(grants, action) } : {}),
    ...(reads ? { sensitiveFields: sensitiveFieldsOf(grants, action) } : {}),
  });
}

/** The ordinary fields the grants write for an action: every one when any grant does, else the named ones. */
function fieldsOf(
  grants: readonly (Grant | DraftGrant)[],
  action: RecordAction,
): string | readonly string[] {
  const named = new Set<string>();
  for (const grant of grants) {
    if (!grant.actions.includes(action)) continue;
    if (grant.fields === "*") return "*";
    for (const field of grant.fields ?? []) named.add(field);
  }
  return [...named].toSorted();
}

/** The sensitive fields the grants read for an action. */
function sensitiveFieldsOf(
  grants: readonly (Grant | DraftGrant)[],
  action: RecordAction,
): readonly string[] {
  const named = new Set<string>();
  for (const grant of grants) {
    if (!grant.actions.includes(action)) continue;
    for (const field of grant.sensitiveFields ?? []) named.add(field);
  }
  return [...named].toSorted();
}

/** The submitted grant as a copy, naming the code grant it replaces. */
function copyOf(
  { object, actions, scope, fields, sensitiveFields }: DraftGrant,
  replaces: string | undefined,
): DraftGrant {
  return {
    object,
    actions: [...actions],
    scope,
    ...(fields === undefined ? {} : { fields }),
    ...(sensitiveFields === undefined ? {} : { sensitiveFields }),
    ...(replaces === undefined ? {} : { replaces }),
  };
}

/** A removed code grant's actions the editor does not offer, kept as a copy so a save never drops them. */
function hiddenCopyOf(
  { object, scope, fields, sensitiveFields }: Grant | DraftGrant,
  actions: readonly RecordAction[],
  replaces: string,
): DraftGrant {
  const writes = actions.some((action) => action === "create" || action === "update");
  const reads = actions.some((action) => action === "read" || action === "update");
  return {
    object,
    actions: [...actions],
    scope,
    ...(writes && fields !== undefined ? { fields } : {}),
    ...(reads && sensitiveFields !== undefined ? { sensitiveFields } : {}),
    replaces,
  };
}
