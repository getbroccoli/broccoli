import type { Grant, RecordAction, Scope } from "@getbroccoli/sdk/security";

import type { StoredGrant } from "./customGrants";
import { onlyRecordsKey } from "./onlyRecords";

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

/** A row of the editor: an object, a scope and one record restriction, with code's and the submitted grants. */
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
 * What a built-in save stores for `submitted`: per object, scope and record restriction, the code
 * grants it removes and the copies it adds. A row that reaches what code's grants reach stores
 * nothing; a row that differs stores the submitted copies and removes every code grant on the row.
 */
export function builtInChanges(
  codeGrants: readonly Grant[],
  submitted: readonly DraftGrant[],
): BuiltInChanges {
  const removed: string[] = [];
  const added: DraftGrant[] = [];
  for (const row of rowsOf(codeGrants, submitted)) {
    if (!rowDiffers(row)) continue;
    const removedGrants = row.code.toSorted((left, right) => left.key.localeCompare(right.key));
    removed.push(...removedGrants.map(({ key }) => key));
    const replaces = removedGrants[0]?.key;
    for (const grant of row.submitted) added.push(copyOf(grant, replaces));
  }
  return { removed, added };
}

/** The rows of code's and the submitted grants, by object, scope and normalised record restriction. */
function rowsOf(codeGrants: readonly Grant[], submitted: readonly DraftGrant[]): Row[] {
  const rows = new Map<string, Row>();
  const rowOf = (object: string, scope: Scope, onlyRecords: unknown) => {
    const key = JSON.stringify([object, scope, onlyRecordsKey(onlyRecords) ?? null]);
    const known = rows.get(key);
    if (known) return known;
    const row: Row = { object, scope, code: [], submitted: [] };
    rows.set(key, row);
    return row;
  };
  for (const grant of codeGrants)
    rowOf(grant.object, grant.scope, grant.onlyRecords).code.push(grant);
  for (const grant of submitted) {
    rowOf(grant.object, grant.scope, grant.onlyRecords).submitted.push(grant);
  }
  return [...rows.values()];
}

/** Whether the submitted grants reach something different from code's for any action in either side. */
function rowDiffers(row: Row): boolean {
  const actions = new Set<RecordAction>(
    [...row.code, ...row.submitted].flatMap((grant) => grant.actions),
  );
  return [...actions].some(
    (action) =>
      reachOf(row.code, row.object, row.scope, action) !==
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
  { object, actions, scope, fields, sensitiveFields, onlyRecords }: DraftGrant,
  replaces: string | undefined,
): DraftGrant {
  return {
    object,
    actions: [...actions],
    scope,
    ...(fields === undefined ? {} : { fields }),
    ...(sensitiveFields === undefined ? {} : { sensitiveFields }),
    ...(onlyRecords === undefined ? {} : { onlyRecords }),
    ...(replaces === undefined ? {} : { replaces }),
  };
}
