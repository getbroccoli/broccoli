import { invalidInput } from "@getbroccoli/sdk";
import type { Grant, RecordAction } from "@getbroccoli/sdk/security";

import { canonicalOnlyRecords } from "../../../core/security";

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

/** The operations a save may offer, once each; throws `operations: not_allowed` for one the catalog does not offer. */
export function parseOperations(submitted: unknown, catalog: readonly string[]): string[] {
  if (!Array.isArray(submitted)) {
    throw invalidInput([{ field: "operations", code: "invalid" }]);
  }
  const operations: string[] = [];
  for (const operation of submitted) {
    if (typeof operation !== "string" || !catalog.includes(operation)) {
      throw invalidInput([{ field: "operations", code: "not_allowed" }]);
    }
    if (!operations.includes(operation)) operations.push(operation);
  }
  return operations;
}

/** The stored operations the catalog no longer offers, kept unchanged so a save never drops them. */
export function hiddenStoredOperations(
  stored: readonly string[],
  catalog: readonly string[],
): string[] {
  return stored.filter((operation) => !catalog.includes(operation));
}

/** Whether two lists hold the same operations, ignoring their order. */
export function sameOperations(left: readonly string[], right: readonly string[]): boolean {
  return left.length === right.length && left.every((operation) => right.includes(operation));
}

/** A profile's operations in words for its history, such as "MANAGE_WORKSPACE, timeOff.MANAGE_SETTINGS". */
export function describeOperations(operations: readonly string[]): string {
  return operations.length === 0 ? "No operations" : operations.join(", ");
}

/** Whether two saves hold the same grants, ignoring keys, grant grouping and action order. */
export function sameGrants(left: readonly ProfileGrant[], right: readonly ProfileGrant[]): boolean {
  return canonicalGrants(left) === canonicalGrants(right);
}

/** A profile's grants in words, such as "View employee (all)", for its history. */
export function describeGrants(grants: readonly ProfileGrant[]): string {
  const described = grants.map(describeGrant);
  return described.length === 0 ? "No permissions" : described.toSorted().join("; ");
}

/** The actions that write ordinary fields; a grant that only reads one is not limited by `fields`. */
const WRITE_ACTIONS: readonly RecordAction[] = ["create", "update"];

/** A grant in words: its actions, object and scope, then the field and record limits it names. */
function describeGrant({
  object,
  actions,
  scope,
  fields,
  sensitiveFields,
  onlyRecords,
}: ProfileGrant): string {
  const ordinary = actions.some((action) => WRITE_ACTIONS.includes(action))
    ? describeOrdinaryFields(fields)
    : null;
  const sensitive = sensitiveFields ?? [];
  const limits = [
    ordinary,
    sensitive.length === 0 ? null : `sensitive: ${sensitive.join(", ")}`,
    onlyRecords === undefined ? null : describeOnlyRecords(onlyRecords),
  ].filter((limit): limit is string => limit !== null);
  const grant = `${actions.map((action) => ACTION_WORDS[action]).join(", ")} ${object} (${scope.replaceAll("_", " ")})`;
  return limits.length === 0 ? grant : `${grant}: ${limits.join("; ")}`;
}

/** A grant's record restriction in words, such as "onlyRecords category: certificates, contract". */
function describeOnlyRecords(onlyRecords: unknown): string {
  if (typeof onlyRecords !== "object" || onlyRecords === null || Array.isArray(onlyRecords)) {
    return `onlyRecords ${JSON.stringify(canonicalOnlyRecords(onlyRecords))}`;
  }
  const entries = Object.entries(onlyRecords as Record<string, unknown>).toSorted(([left], [right]) =>
    left.localeCompare(right),
  );
  const described = entries
    .map(([key, value]) =>
      Array.isArray(value)
        ? `${key}: ${value.map(String).toSorted().join(", ")}`
        : `${key}: ${String(value)}`,
    )
    .join("; ");
  return `onlyRecords ${described}`;
}

/** The ordinary fields a writing grant names: nothing for every field, "no ordinary fields" for none, named or omitted. */
function describeOrdinaryFields(fields: ProfileGrant["fields"]): string | null {
  if (fields === "*") return null;
  const names = fields ?? [];
  return names.length === 0 ? "no ordinary fields" : names.join(", ");
}

/** The grants as one comparable string: grant grouping, action order and key never matter. */
function canonicalGrants(grants: readonly ProfileGrant[]): string {
  return grants
    .flatMap(({ object, actions, scope, fields, sensitiveFields, onlyRecords }) =>
      actions.map((action) =>
        JSON.stringify({
          object,
          action,
          scope,
          fields: namedFields(fields)?.toSorted() ?? fields,
          sensitiveFields: [...(sensitiveFields ?? [])].toSorted(),
          ...(onlyRecords === undefined
            ? {}
            : { onlyRecords: canonicalOnlyRecords(onlyRecords) }),
        }),
      ),
    )
    .toSorted()
    .join("\n");
}

/** The grant's named fields, or null when it asks for every ordinary field. */
function namedFields(fields: ProfileGrant["fields"]): readonly string[] | null {
  return typeof fields === "object" ? fields : null;
}
