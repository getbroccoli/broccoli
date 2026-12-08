import type { Grant, RecordAction } from "@broccoli/sdk/security";

import { mayGrantAtScope, type PermissionCatalog, type StoredGrant } from "../../../core/security";

/** A profile grant as the editor submits it, before it gets its generated key. */
export type ProfileGrant = Omit<Grant, "key" | "object"> & { object: string };

/** The limits the grid cannot express, kept from the stored grant an action leaves unchanged. */
type GrantLimits = Pick<ProfileGrant, "fields" | "sensitiveFields">;

/** What each record action is called in a profile's history. */
const ACTION_WORDS: Record<RecordAction, string> = {
  create: "Create",
  read: "View",
  update: "Edit",
  delete: "Delete",
  act_as: "Act as",
};

/** The stored grants a grid save cannot submit, unchanged: every grant on an object the catalog no longer offers, and Add outside Everyone. */
export function hiddenStoredGrants(
  stored: readonly StoredGrant[],
  catalog: PermissionCatalog,
): StoredGrant[] {
  return stored.flatMap((grant) => {
    if (!Object.hasOwn(catalog, grant.object)) return [grant];
    const actions = grant.actions.filter((action) => !mayGrantAtScope(action, grant.scope));
    return actions.length === 0 ? [] : [{ ...grant, actions }];
  });
}

/**
 * The submitted grants with the restrictions the grid cannot express kept from the stored grant
 * each action leaves unchanged: its named fields and its sensitive fields. A submitted grant whose
 * actions left stored grants with different limits becomes one grant per limit set; an action with
 * no matching stored grant takes the grid's own limits. A stored grant no action claimed survives
 * with its own limits, cut down to the actions the grid still ticks, because grants union at runtime.
 */
export function mergeGridGrants(
  stored: readonly StoredGrant[],
  submitted: readonly ProfileGrant[],
): ProfileGrant[] {
  const claimed = new Set<string>();
  const merged = submitted.flatMap((grant) => splitByStoredLimits(stored, grant, claimed));
  return [...merged, ...unclaimedStoredGrants(stored, submitted, claimed)];
}

/** Whether two saves hold the same grants, ignoring keys, grant grouping and action order. */
export function sameGrants(left: readonly ProfileGrant[], right: readonly ProfileGrant[]): boolean {
  return canonicalGrants(left) === canonicalGrants(right);
}

/** A profile's grants in words, such as "View employee (all)", for its history. */
export function describeGrants(grants: readonly ProfileGrant[]): string {
  const described = grants.map(
    ({ object, actions, scope }) =>
      `${actions.map((action) => ACTION_WORDS[action]).join(", ")} ${object} (${scope.replaceAll("_", " ")})`,
  );
  return described.length === 0 ? "No permissions" : described.toSorted().join("; ");
}

/** The grants as one comparable string: grant grouping, action order and key never matter. */
function canonicalGrants(grants: readonly ProfileGrant[]): string {
  return grants
    .flatMap(({ object, actions, scope, fields, sensitiveFields }) =>
      actions.map((action) =>
        JSON.stringify({
          object,
          action,
          scope,
          fields: namedFields(fields)?.toSorted() ?? fields,
          sensitiveFields: [...(sensitiveFields ?? [])].toSorted(),
        }),
      ),
    )
    .toSorted()
    .join("\n");
}

/** One submitted grant as the stored grants its actions match, one part per distinct limit set. */
function splitByStoredLimits(
  stored: readonly StoredGrant[],
  submitted: ProfileGrant,
  claimed: Set<string>,
): ProfileGrant[] {
  const parts: { actions: RecordAction[]; limits: GrantLimits }[] = [];
  for (const action of submitted.actions) {
    const position = positionOfAction(stored, submitted, action, claimed);
    const limits = limitsOf(position === -1 ? undefined : stored[position]!, submitted);
    if (position !== -1) claimed.add(claimOf(position, action));
    const part = parts.find((candidate) => hasSameLimits(candidate.limits, limits));
    if (part) part.actions.push(action);
    else parts.push({ actions: [action], limits });
  }
  return parts.map(({ actions, limits }) => ({ ...submitted, actions, ...limits }));
}

/** The stored grants no submitted action claimed, cut down to the actions the grid still ticks. */
function unclaimedStoredGrants(
  stored: readonly StoredGrant[],
  submitted: readonly ProfileGrant[],
  claimed: ReadonlySet<string>,
): ProfileGrant[] {
  return stored.flatMap((existing, position) => {
    const actions = existing.actions.filter(
      (action) => isTicked(submitted, existing, action) && !claimed.has(claimOf(position, action)),
    );
    return actions.length === 0 ? [] : [keptGrant(existing, actions)];
  });
}

/** Whether the grid still ticks the action on the stored grant's row. */
function isTicked(
  submitted: readonly ProfileGrant[],
  existing: StoredGrant,
  action: RecordAction,
): boolean {
  return submitted.some(
    (grant) => isSameGridScope(grant, existing) && grant.actions.includes(action),
  );
}

/** A stored grant as the editor's shape, so a new key is generated for it on save. */
function keptGrant(existing: StoredGrant, actions: readonly RecordAction[]): ProfileGrant {
  return {
    object: existing.object,
    actions,
    scope: existing.scope,
    fields: existing.fields,
    sensitiveFields: existing.sensitiveFields,
  };
}

/** The first stored grant on the same row that gives the action and no other part claimed it. */
function positionOfAction(
  stored: readonly StoredGrant[],
  submitted: ProfileGrant,
  action: RecordAction,
  claimed: ReadonlySet<string>,
): number {
  return stored.findIndex(
    (existing, index) =>
      isSameGridScope(existing, submitted) &&
      existing.actions.includes(action) &&
      !claimed.has(claimOf(index, action)),
  );
}

/** The restrictions an action keeps: its stored grant's as stored, otherwise the grid's. */
function limitsOf(existing: StoredGrant | undefined, submitted: ProfileGrant): GrantLimits {
  if (!existing) {
    return { fields: submitted.fields, sensitiveFields: submitted.sensitiveFields };
  }

  return {
    fields: existing.fields,
    sensitiveFields: existing.sensitiveFields ?? submitted.sensitiveFields,
  };
}

function hasSameLimits(left: GrantLimits, right: GrantLimits): boolean {
  return JSON.stringify(left) === JSON.stringify(right);
}

/** The grant's named fields, or null when it asks for every ordinary field. */
function namedFields(fields: ProfileGrant["fields"]): readonly string[] | null {
  return typeof fields === "object" ? fields : null;
}

/** Whether two grants would sit on the same grid row: the same object at the same scope. */
function isSameGridScope(left: ProfileGrant, right: ProfileGrant): boolean {
  return left.object === right.object && left.scope === right.scope;
}

/** One stored grant's claim on one action, so a split part never takes it twice. */
function claimOf(position: number, action: RecordAction): string {
  return `${position}:${action}`;
}
