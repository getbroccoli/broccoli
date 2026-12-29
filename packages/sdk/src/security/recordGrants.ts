import type { Grant, PermissionObject, RecordAction, RecordScope } from "./permissions";
import {
  grantsWithoutOnlyRecords,
  isWellFormedOnlyRecords,
  reachesRecordValue,
} from "./recordValueScope";
import type { ScopeResolver } from "./scopeResolver";
import type { RecordValue, SignedInUser } from "./securityContext";

/** Broccoli itself holds every field of every record. */
export const SYSTEM_GRANT: readonly Pick<Grant, "scope" | "fields">[] = [
  { scope: "all", fields: "*" },
];

/** Whether any grant on the object for the action exists, including a well-formed narrowing. */
export function hasGrantOf(
  grants: readonly Grant[],
  object: PermissionObject,
  action: RecordAction,
  isSystem: boolean,
  acting: boolean,
): boolean {
  return (
    isSystem ||
    grants.some(
      (grant) =>
        grant.object === object &&
        grant.actions.includes(action) &&
        (grant.onlyRecords === undefined ||
          // A narrowed self grant reaches no record while someone acts as its holder.
          (isWellFormedOnlyRecords(grant.onlyRecords) && !(grant.scope === "self" && acting))),
    )
  );
}

/** The grants on the object for the action that reach the record's value, or all plain ones without a value. */
export function grantsOf(
  grants: readonly Grant[],
  object: PermissionObject,
  action: RecordAction,
  user: Pick<SignedInUser, "isOwner"> | null,
  actor: SignedInUser | null,
  record?: RecordValue,
): readonly Grant[] {
  if (!record) return grantsWithoutOnlyRecords(grants, object, action);
  const value = reachValue(user, actor, record);
  return grants.filter((grant) => reachesRecordValue(grant, object, action, value, actor !== null));
}

/** The owner not acting reaches every record value as ordinary; acting as someone uses their rights. */
export function reachValue(
  user: Pick<SignedInUser, "isOwner"> | null,
  actor: SignedInUser | null,
  record: RecordValue,
): RecordValue {
  return user?.isOwner === true && actor === null
    ? { ...record, sensitive: false, unregistered: false }
    : record;
}

/** The subjects whose sensitive field the grants naming it reach, for the record value when given. */
export function sensitiveScopeOf(
  grants: readonly Grant[],
  resolver: ScopeResolver,
  object: PermissionObject,
  action: RecordAction,
  fieldId: string,
  record: RecordValue | undefined,
  user: Pick<SignedInUser, "isOwner"> | null,
  actor: SignedInUser | null,
  isSystem: boolean,
): Promise<RecordScope> {
  if (isSystem) return Promise.resolve("all");
  const reaching = grantsOf(grants, object, action, user, actor, record);
  return resolver.resolve(
    reaching.flatMap(({ scope, sensitiveFields }) =>
      // Acting as someone uses their grants, never their own sensitive values.
      sensitiveFields?.includes(fieldId) && !(scope === "self" && actor !== null) ? [scope] : [],
    ),
    action,
  );
}
