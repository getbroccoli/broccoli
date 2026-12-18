import { invalidInput } from "@getbroccoli/sdk";
import type { FieldError } from "@getbroccoli/sdk";
import type { Grant, RecordAction, Scope } from "@getbroccoli/sdk/security";

import { onlyRecordsKey } from "./onlyRecords";

/**
 * What the editor may grant on one object: the actions it supports, its ordinary editable
 * fields and the fields it currently treats as sensitive.
 */
export type PermissionCatalog = Record<
  string,
  {
    actions: readonly RecordAction[];
    fields: readonly string[];
    sensitiveFields: readonly string[];
    /** The registered property this object's records narrow by, when it has one. */
    property?: { name: string };
  }
>;

/**
 * A grant stored in a profile; its object may be one the catalog no longer offers, such as a
 * switched-off module's, and a copy of a built-in grant names the grant it replaces.
 */
export interface StoredGrant extends Omit<Grant, "object"> {
  object: string;
  /** The built-in grant this copy narrows or replaces; absent on a plain addition. */
  replaces?: string;
}

/** Every action a grant may give; typed as a record, so a new action cannot be left out. */
const ACTIONS: Record<RecordAction, true> = {
  create: true,
  read: true,
  update: true,
  delete: true,
  act_as: true,
};

/** Every scope a grant may reach; typed as a record, so a new scope cannot be left out. */
const SCOPES: Record<Scope, true> = {
  self: true,
  direct_reports: true,
  all_reports: true,
  managers: true,
  all: true,
};

/** The ordinary fields `"*"` withholds on `self` and `managers`; mirrors the SDK's wildcard rule. */
const WITHHELD_FIELDS: readonly string[] = ["managerId", "email"];

/** Whether a grant may name an action at a scope: nobody is the subject of a record being created, so only Everyone may Add. */
export function mayGrantAtScope(action: RecordAction, scope: Scope): boolean {
  return action !== "create" || scope === "all";
}

/**
 * Draft grants in the editor's shape; throws `invalidInput` with one field error per problem. A
 * grant equal by shape to one in `stored` is echoed unchanged, so stored grants the editor cannot
 * validate stay as they are.
 */
export function parseCustomGrants(
  input: unknown,
  catalog: PermissionCatalog,
  stored: readonly StoredGrant[] = [],
): Omit<Grant, "key">[] {
  if (!Array.isArray(input)) {
    throw invalidInput([{ field: "grants", code: "invalid" }]);
  }
  const errors: FieldError[] = [];
  const grants = input.flatMap((raw, index) => {
    const echoed = echoOf(raw, stored);
    if (echoed) return [echoed];
    const grant = parseGrant(raw, index, catalog, errors);
    return grant ? [grant] : [];
  });
  if (errors.length > 0) {
    throw invalidInput(errors);
  }
  return grants;
}

/** The submitted grant unchanged when its shape matches a stored grant, else null. */
function echoOf(raw: unknown, stored: readonly StoredGrant[]): Omit<Grant, "key"> | null {
  if (typeof raw !== "object" || raw === null || Array.isArray(raw)) return null;
  const input = raw as Record<string, unknown>;
  if (!stored.some((grant) => sameGrantShape(input, grant))) return null;
  const grant: Omit<Grant, "key"> = {
    object: input.object as Grant["object"],
    actions: [...(input.actions as readonly RecordAction[])],
    scope: input.scope as Scope,
  };
  if (input.fields !== undefined) {
    grant.fields = input.fields === "*" ? "*" : [...(input.fields as readonly string[])];
  }
  if (input.sensitiveFields !== undefined) {
    grant.sensitiveFields = [...(input.sensitiveFields as readonly string[])];
  }
  if (input.onlyRecords !== undefined) {
    grant.onlyRecords = input.onlyRecords as Grant["onlyRecords"];
  }
  return grant;
}

/** Whether two grants agree in shape, ignoring keys and the order of every list. */
function sameGrantShape(input: Record<string, unknown>, stored: StoredGrant): boolean {
  return (
    input.object === stored.object &&
    input.scope === stored.scope &&
    sameStringList(input.actions, stored.actions) &&
    sameFieldsShape(input.fields, stored.fields) &&
    sameOptionalStringList(input.sensitiveFields, stored.sensitiveFields) &&
    onlyRecordsKey(input.onlyRecords) === onlyRecordsKey(stored.onlyRecords)
  );
}

function sameFieldsShape(left: unknown, right: unknown): boolean {
  if (left === "*" || right === "*") return left === right;
  return sameOptionalStringList(left, right);
}

function sameOptionalStringList(left: unknown, right: unknown): boolean {
  if (left === undefined || right === undefined) return left === right;
  return sameStringList(left, right);
}

function sameStringList(left: unknown, right: unknown): boolean {
  const leftList = stringListOf(left);
  const rightList = stringListOf(right);
  if (leftList === null || rightList === null || leftList.length !== rightList.length) {
    return false;
  }
  const rightSorted = rightList.toSorted();
  return leftList.toSorted().every((value, index) => value === rightSorted[index]);
}

function stringListOf(value: unknown): string[] | null {
  if (!Array.isArray(value) || !value.every((item): item is string => typeof item === "string")) {
    return null;
  }
  return value;
}

/** One draft grant; pushes each problem it finds and returns null unless all of them passed. */
function parseGrant(
  raw: unknown,
  index: number,
  catalog: PermissionCatalog,
  errors: FieldError[],
): Omit<Grant, "key"> | null {
  if (typeof raw !== "object" || raw === null) {
    errors.push({ field: `grants.${index}`, code: "invalid" });
    return null;
  }
  const input = raw as Record<string, unknown>;
  const object = input.object;
  const offered =
    typeof object === "string" && Object.hasOwn(catalog, object) ? catalog[object] : undefined;
  if (!offered) {
    errors.push({ field: `grants.${index}.object`, code: "invalid" });
  }
  const actions = parseActions(input.actions, index, offered?.actions, errors);
  const scope = parseScope(input.scope, index, errors);
  if (scope !== null && actions?.some((action) => !mayGrantAtScope(action, scope))) {
    errors.push({ field: `grants.${index}.scope`, code: "not_allowed" });
  }
  const draft: DraftGrant = { index, offered, actions, scope };
  const fields = parseFields(input.fields, draft, errors);
  const sensitiveFields = parseSensitiveFields(input.sensitiveFields, draft, errors);
  const onlyRecords = parseOnlyRecords(input.onlyRecords, draft, errors);
  if (
    !offered ||
    !actions ||
    !scope ||
    fields === null ||
    sensitiveFields === null ||
    onlyRecords === null
  ) {
    return null;
  }
  return {
    object: object as Grant["object"],
    actions,
    scope,
    ...(fields === undefined ? {} : { fields }),
    ...(sensitiveFields === undefined ? {} : { sensitiveFields }),
    ...(onlyRecords === undefined ? {} : { onlyRecords }),
  };
}

/** The object's actions named by the grant; an unknown name is invalid, one it does not support not allowed. */
function parseActions(
  raw: unknown,
  index: number,
  supported: readonly RecordAction[] | undefined,
  errors: FieldError[],
): RecordAction[] | null {
  if (!Array.isArray(raw) || raw.length === 0) {
    errors.push({ field: `grants.${index}.actions`, code: "invalid" });
    return null;
  }
  const actions: RecordAction[] = [];
  let passed = true;
  for (const action of raw) {
    if (typeof action !== "string" || !Object.hasOwn(ACTIONS, action)) {
      errors.push({ field: `grants.${index}.actions`, code: "invalid" });
      passed = false;
      continue;
    }
    if (supported !== undefined && !supported.includes(action as RecordAction)) {
      errors.push({ field: `grants.${index}.actions`, code: "not_allowed" });
      passed = false;
      continue;
    }
    actions.push(action as RecordAction);
  }
  return passed ? actions : null;
}

function parseScope(raw: unknown, index: number, errors: FieldError[]): Scope | null {
  if (typeof raw !== "string" || !Object.hasOwn(SCOPES, raw)) {
    errors.push({ field: `grants.${index}.scope`, code: "invalid" });
    return null;
  }
  return raw as Scope;
}

/**
 * The record restriction a grant can save: one key naming the object's registered property, with a
 * non-empty list of unique non-empty strings; unknown values stay because the runtime refuses them.
 */
function parseOnlyRecords(
  raw: unknown,
  draft: DraftGrant,
  errors: FieldError[],
): Readonly<Record<string, readonly string[]>> | undefined | null {
  const { index, offered } = draft;
  if (raw === undefined) return undefined;
  if (!offered) return null;
  const field = `grants.${index}.onlyRecords`;
  const entries = plainEntries(raw);
  if (entries === null || entries.length !== 1) {
    errors.push({ field, code: "invalid" });
    return null;
  }
  const entry = entries[0];
  const [key, value] = entry ?? ["", undefined];
  const values = stringListOf(value);
  if (
    values === null ||
    values.length === 0 ||
    values.some((one) => one.length === 0) ||
    new Set(values).size !== values.length
  ) {
    errors.push({ field, code: "invalid" });
    return null;
  }
  if (!offered.property || key !== offered.property.name) {
    errors.push({ field, code: "not_allowed" });
    return null;
  }
  return { [key]: [...values] };
}

function plainEntries(raw: unknown): [string, unknown][] | null {
  if (typeof raw !== "object" || raw === null || Array.isArray(raw)) return null;
  return Object.entries(raw as Record<string, unknown>);
}

/** The parts of a draft grant the field rules depend on: its place in the list and what it parsed to. */
type DraftGrant = {
  index: number;
  offered: PermissionCatalog[string] | undefined;
  actions: readonly RecordAction[] | null;
  scope: Scope | null;
};

/**
 * The fields the grant writes: `"*"` or the named ordinary editable ones, absent only when the
 * grant writes nothing. A named list never rides on `create`, and on `self` or `managers` never
 * names a withheld field.
 */
function parseFields(
  raw: unknown,
  draft: DraftGrant,
  errors: FieldError[],
): readonly string[] | "*" | undefined | null {
  const { index, offered, actions, scope } = draft;
  // An unknown object already refused the grant, and its fields cannot be checked.
  if (!offered) return null;
  if (raw === undefined) {
    if (actions?.some((action) => action === "create" || action === "update")) {
      errors.push({ field: `grants.${index}.fields`, code: "invalid" });
    }
    return undefined;
  }
  if (raw === "*") return "*";
  const names = parseOfferedNames(raw, offered.fields, `grants.${index}.fields`, errors);
  if (names === null) return null;
  const creates = actions?.includes("create") ?? false;
  const withheld =
    scope !== null &&
    (scope === "self" || scope === "managers") &&
    names.some((name) => WITHHELD_FIELDS.includes(name));
  if (creates || withheld) {
    errors.push({ field: `grants.${index}.fields`, code: "not_allowed" });
    return null;
  }
  return names;
}

/**
 * The sensitive fields the grant reaches: names among the object's current sensitive ones, on a
 * grant that reads them; a writer must read them too, so a write cannot reveal a value.
 */
function parseSensitiveFields(
  raw: unknown,
  draft: DraftGrant,
  errors: FieldError[],
): readonly string[] | undefined | null {
  const { index, offered, actions } = draft;
  // An unknown object already refused the grant, and its fields cannot be checked.
  if (!offered) return null;
  if (raw === undefined) return undefined;
  const names = parseOfferedNames(
    raw,
    offered.sensitiveFields,
    `grants.${index}.sensitiveFields`,
    errors,
  );
  if (names === null) return null;
  if (names.length > 0 && actions !== null && !actions.includes("read")) {
    errors.push({ field: `grants.${index}.sensitiveFields`, code: "not_allowed" });
    return null;
  }
  return names;
}

/**
 * The distinct names in a field list, each one the object offers; null with a field error when the
 * list holds anything else, names one it does not offer, or repeats one.
 */
function parseOfferedNames(
  raw: unknown,
  offered: readonly string[],
  field: string,
  errors: FieldError[],
): string[] | null {
  if (!Array.isArray(raw)) {
    errors.push({ field, code: "invalid" });
    return null;
  }
  const names: string[] = [];
  for (const name of raw) {
    if (typeof name !== "string" || names.includes(name) || !offered.includes(name)) {
      errors.push({ field, code: "invalid" });
      return null;
    }
    names.push(name);
  }
  return names;
}
