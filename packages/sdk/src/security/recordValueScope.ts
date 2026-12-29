import type { Grant, PermissionObject, RecordAction, RecordScope } from "./permissions";
import type { RecordValue } from "./securityContext";
import type { ScopeResolver } from "./scopeResolver";

/**
 * The subjects whose records with this value the grants reach for the action; a grant naming no
 * record value reaches an ordinary record but never a sensitive one.
 */
export function recordValueScope(
  grants: readonly Grant[],
  subjects: ScopeResolver,
  object: PermissionObject,
  action: RecordAction,
  record: RecordValue,
  acting: boolean,
): Promise<RecordScope> {
  return subjects.resolve(
    grants.flatMap((grant) =>
      reachesRecordValue(grant, object, action, record, acting) ? [grant.scope] : [],
    ),
    action,
  );
}

/**
 * The grants on the object for the action without `onlyRecords`, which every check that does not
 * name a record value uses; a narrowed grant then reaches records only through `recordValueScope`.
 */
export function grantsWithoutOnlyRecords(
  grants: readonly Grant[],
  object: PermissionObject,
  action: RecordAction,
): readonly Grant[] {
  return grants.filter(
    (grant) =>
      grant.object === object && grant.actions.includes(action) && grant.onlyRecords === undefined,
  );
}

/** Whether a stored `onlyRecords` is an object naming one property with a list of values. */
export function isWellFormedOnlyRecords(onlyRecords: unknown): boolean {
  if (typeof onlyRecords !== "object" || onlyRecords === null || Array.isArray(onlyRecords)) {
    return false;
  }
  const keys = Object.keys(onlyRecords);
  return keys.length === 1 && Array.isArray((onlyRecords as Record<string, unknown>)[keys[0]!]);
}

/**
 * Whether the grant reaches this record for the action: unnamed when the record is ordinary, and
 * otherwise only through a grant naming exactly this property and value, unless it is `self` and
 * someone acts as the caller.
 */
export function reachesRecordValue(
  grant: Grant,
  object: PermissionObject,
  action: RecordAction,
  record: RecordValue,
  acting: boolean,
): boolean {
  if (grant.object !== object || !grant.actions.includes(action)) return false;
  // A value no property registers is named by no grant; the owner's context clears `unregistered`.
  if (record.unregistered) return false;
  const { onlyRecords } = grant;
  if (onlyRecords === undefined) return !record.sensitive;
  if (!isWellFormedOnlyRecords(onlyRecords)) return false;
  const properties = Object.keys(onlyRecords);
  const values: unknown = onlyRecords[record.property];
  return (
    properties.length === 1 &&
    properties[0] === record.property &&
    Array.isArray(values) &&
    values.includes(record.value) &&
    !(grant.scope === "self" && acting)
  );
}
