import { invalidInput } from "@broccoli/sdk";
import type { FieldError } from "@broccoli/sdk";
import type { Grant, RecordAction, Scope } from "@broccoli/sdk/security";

/** What the editor may grant on one object: the actions it supports. */
export type PermissionCatalog = Record<string, { actions: readonly RecordAction[] }>;

/** A grant stored in a profile; its object may be one the catalog no longer offers, such as a switched-off module's. */
export interface StoredGrant extends Omit<Grant, "object"> {
  object: string;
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

/** Whether a grant may name an action at a scope: nobody is the subject of a record being created, so only Everyone may Add. */
export function mayGrantAtScope(action: RecordAction, scope: Scope): boolean {
  return action !== "create" || scope === "all";
}

/** Draft grants in the editor's shape; throws `invalidInput` with one field error per problem. */
export function parseCustomGrants(
  input: unknown,
  catalog: PermissionCatalog,
): Omit<Grant, "key">[] {
  if (!Array.isArray(input)) {
    throw invalidInput([{ field: "grants", code: "invalid" }]);
  }
  const errors: FieldError[] = [];
  const grants = input.flatMap((raw, index) => {
    const grant = parseGrant(raw, index, catalog, errors);
    return grant ? [grant] : [];
  });
  if (errors.length > 0) {
    throw invalidInput(errors);
  }
  return grants;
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
  const fields = parseFields(input.fields, index, errors);
  // A grant that writes must say which fields, so an absent list is refused.
  if (
    input.fields === undefined &&
    actions?.some((action) => action === "create" || action === "update")
  ) {
    errors.push({ field: `grants.${index}.fields`, code: "invalid" });
  }
  const sensitiveFields = input.sensitiveFields;
  if (
    sensitiveFields !== undefined &&
    (!Array.isArray(sensitiveFields) || sensitiveFields.length > 0)
  ) {
    errors.push({ field: `grants.${index}.sensitiveFields`, code: "not_allowed" });
  }
  if (!offered || !actions || !scope) {
    return null;
  }
  return {
    object: object as Grant["object"],
    actions,
    scope,
    ...(fields === undefined ? {} : { fields }),
    ...(Array.isArray(sensitiveFields) ? { sensitiveFields: [] } : {}),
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

/** `"*"` or absent; absent is invalid on a grant that creates or updates, and a named field list comes with the per-field editor later. */
function parseFields(
  raw: unknown,
  index: number,
  errors: FieldError[],
): readonly string[] | "*" | undefined {
  if (raw === undefined) return undefined;
  if (raw === "*") return "*";
  errors.push({ field: `grants.${index}.fields`, code: "not_allowed" });
  return undefined;
}
