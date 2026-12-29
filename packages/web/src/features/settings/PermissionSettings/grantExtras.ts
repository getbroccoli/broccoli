import type { ProfileGrant, Scope } from "./profileGrid";

type CatalogObject = { object: string; actions: readonly string[] };

/** Every scope, in the order the saved grants name them. */
export const SCOPES: readonly Scope[] = [
  "self",
  "direct_reports",
  "all_reports",
  "managers",
  "all",
];

function isScope(value: string): value is Scope {
  return SCOPES.includes(value as Scope);
}

/** Whether a stored `onlyRecords` names one property with a non-empty list of non-empty string values. */
export function isWellFormedOnlyRecords(
  onlyRecords: unknown,
): onlyRecords is Readonly<Record<string, readonly string[]>> {
  if (typeof onlyRecords !== "object" || onlyRecords === null || Array.isArray(onlyRecords)) {
    return false;
  }
  const keys = Object.keys(onlyRecords);
  if (keys.length !== 1) return false;
  const values = (onlyRecords as Record<string, unknown>)[keys[0]!];
  return (
    Array.isArray(values) &&
    values.length > 0 &&
    values.every((value) => typeof value === "string" && value.length > 0)
  );
}

/** The grants narrowed by a well-formed record restriction, in their order. */
export function restrictedGrants(grants: readonly ProfileGrant[]): ProfileGrant[] {
  return grants.filter((grant) => isWellFormedOnlyRecords(grant.onlyRecords));
}

/** The grants the grid cannot show: an unoffered object or action, Add outside Everyone, a literal `["*"]` field list, or a malformed or empty record restriction. */
export function otherGrants(
  grants: readonly ProfileGrant[],
  objects: readonly CatalogObject[],
): ProfileGrant[] {
  const catalog = new Map(objects.map(({ object, actions }) => [object, actions]));
  return grants.filter((grant) => {
    if (isWellFormedOnlyRecords(grant.onlyRecords)) return false;
    if (grant.onlyRecords !== undefined) return true;
    if (!isScope(grant.scope) || grant.actions.length === 0) return true;
    if (Array.isArray(grant.fields) && grant.fields.includes("*")) return true;
    const offered = catalog.get(grant.object);
    if (!offered) return true;
    if (grant.actions.some((action) => !offered.includes(action))) return true;
    return grant.actions.includes("create") && grant.scope !== "all";
  });
}

/** The keys and each string list of a stored restriction sorted, so equal narrowings compare equal. */
export function canonicalOnlyRecords(restriction: unknown): unknown {
  if (typeof restriction !== "object" || restriction === null) return restriction;
  const record = restriction as Record<string, unknown>;
  return Object.keys(record)
    .toSorted()
    .map((key) => {
      const value = record[key];
      return [key, Array.isArray(value) ? (value as unknown[]).toSorted() : value];
    });
}
