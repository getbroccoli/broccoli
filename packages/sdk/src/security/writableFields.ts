import type { Scope } from "./permissions";

/**
 * The fields a write may change: "*" for every ordinary one, the named ones, or every one but the
 * named ones, which a "*" on `self` or `managers` gives.
 */
export type WritableFields = "*" | readonly string[] | { readonly except: readonly string[] };

/**
 * Every ordinary field a "*" withholds on `self` and `managers`: the reporting line would let a
 * holder move themselves or their manager, and the invite address decides who may sign in.
 */
export const WILDCARD_EXCLUDED_FIELDS: readonly string[] = ["managerId", "email"];

/** Whether a "*" at this scope withholds the fields above instead of reaching every ordinary field. */
export function isWildcardNarrowed(scope: Scope): boolean {
  return scope === "self" || scope === "managers";
}

/** A wildcard grant's fields: every ordinary one, but on `self` or `managers` not the ones above. */
export function wildcardFields(scope: Scope): WritableFields {
  return isWildcardNarrowed(scope) ? { except: WILDCARD_EXCLUDED_FIELDS } : "*";
}

/** The union of two reaches' writable fields. */
export function unionFields(before: WritableFields, fields: WritableFields): WritableFields {
  if (before === "*" || fields === "*") return "*";
  if ("except" in before) {
    const except =
      "except" in fields
        ? before.except.filter((field) => fields.except.includes(field))
        : before.except.filter((field) => !fields.includes(field));
    return except.length === 0 ? "*" : { except };
  }
  if ("except" in fields) {
    const except = fields.except.filter((field) => !before.includes(field));
    return except.length === 0 ? "*" : { except };
  }
  return [...new Set([...before, ...fields])];
}

/** Whether these writable fields let one change this field. */
export function isWritableField(fields: WritableFields, field: string): boolean {
  if (fields === "*") return true;
  return "except" in fields ? !fields.except.includes(field) : fields.includes(field);
}
