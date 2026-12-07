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
 * they leave unchanged: its named fields and its sensitive fields. A changed grant takes the grid's
 * own limits.
 */
export function mergeGridGrants(
  stored: readonly StoredGrant[],
  submitted: readonly ProfileGrant[],
): ProfileGrant[] {
  const claimed = new Set<number>();
  return submitted.map((grant) => {
    const index = stored.findIndex(
      (existing, position) => !claimed.has(position) && isSameGridGrant(existing, grant),
    );
    const existing = index === -1 ? undefined : stored[index];
    if (existing) claimed.add(index);
    if (!existing) return grant;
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

/** Whether a submitted grant leaves the stored grant's object, actions and scope unchanged. */
function isSameGridGrant(left: ProfileGrant, right: ProfileGrant): boolean {
  return (
    left.object === right.object &&
    left.scope === right.scope &&
    [...left.actions].toSorted().join() === [...right.actions].toSorted().join()
  );
}
