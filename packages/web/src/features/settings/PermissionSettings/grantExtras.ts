import type { ProfileGrant } from "./profileGrid";

type CatalogObject = { object: string; actions: readonly string[] };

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

/** The grants the grid cannot show: an unoffered object or action, Add outside Everyone, or a malformed or empty record restriction. */
export function otherGrants(
  grants: readonly ProfileGrant[],
  objects: readonly CatalogObject[],
): ProfileGrant[] {
  const catalog = new Map(objects.map(({ object, actions }) => [object, actions]));
  return grants.filter((grant) => {
    if (isWellFormedOnlyRecords(grant.onlyRecords)) return false;
    if (grant.onlyRecords !== undefined) return true;
    const offered = catalog.get(grant.object);
    if (!offered) return true;
    if (grant.actions.some((action) => !offered.includes(action))) return true;
    return grant.actions.includes("create") && grant.scope !== "all";
  });
}

/** One `onlyRecords` value with its object keys and string value lists sorted, so equal narrowings compare equal. */
export function canonicalOnlyRecords(onlyRecords: unknown): unknown {
  if (Array.isArray(onlyRecords)) {
    return onlyRecords.every((value): value is string => typeof value === "string")
      ? [...onlyRecords].toSorted()
      : onlyRecords.map(canonicalOnlyRecords);
  }
  if (typeof onlyRecords !== "object" || onlyRecords === null) return onlyRecords;
  const record = onlyRecords as Record<string, unknown>;
  return Object.fromEntries(
    Object.keys(record)
      .toSorted()
      .map((key) => [key, canonicalOnlyRecords(record[key])]),
  );
}
