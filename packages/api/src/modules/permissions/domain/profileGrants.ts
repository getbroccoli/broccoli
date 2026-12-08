import type { Grant, RecordAction } from "@broccoli/sdk/security";

import type { StoredGrant } from "../../../core/security";

/** A profile grant as the editor submits it, before it gets its generated key. */
export type ProfileGrant = Omit<Grant, "key" | "object"> & { object: string };

/** What each record action is called in a profile's history. */
const ACTION_WORDS: Record<RecordAction, string> = {
  create: "Create",
  read: "View",
  update: "Edit",
  delete: "Delete",
  act_as: "Act as",
};

/**
 * The submitted grants with the restrictions the grid cannot express kept from the stored grant
 * they leave unchanged: its named fields and its sensitive fields. Each action matches its stored
 * grant on object and scope, so a split part keeps the restrictions; a changed grant takes the
 * grid's own limits.
 */
export function mergeGridGrants(
  stored: readonly StoredGrant[],
  submitted: readonly ProfileGrant[],
): ProfileGrant[] {
  const claimed = new Set<string>();
  return submitted.map((grant) => {
    const position = stored.findIndex(
      (existing, index) =>
        grant.actions.length > 0 &&
        isSameGridScope(existing, grant) &&
        grant.actions.every(
          (action) => existing.actions.includes(action) && !claimed.has(claimOf(index, action)),
        ),
    );
    if (position === -1) return grant;
    for (const action of grant.actions) claimed.add(claimOf(position, action));
    const existing = stored[position]!;
    const fields = namedFields(existing.fields);
    return {
      ...grant,
      ...(fields ? { fields: [...fields] } : {}),
      ...(existing.sensitiveFields === undefined
        ? {}
        : { sensitiveFields: [...existing.sensitiveFields] }),
    };
  });
}

/** Whether two saves hold the same grants, ignoring the keys a save regenerates. */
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

/** The grants as one comparable string: grant order, action order and key never matter. */
function canonicalGrants(grants: readonly ProfileGrant[]): string {
  return grants
    .map(({ object, actions, scope, fields, sensitiveFields }) =>
      JSON.stringify({
        object,
        actions: [...actions].toSorted(),
        scope,
        fields: namedFields(fields)?.toSorted() ?? fields,
        sensitiveFields: [...(sensitiveFields ?? [])].toSorted(),
      }),
    )
    .toSorted()
    .join("\n");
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
