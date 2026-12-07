import type { Scope } from "./permissions";

/**
 * The fields a write may change: "*" for every ordinary one, the named ones, or every one but the
 * named ones, which a "*" on `self` or `managers` gives.
 */
export type WritableFields = "*" | readonly string[] | { readonly except: readonly string[] };

/**
 * What a "*" on `self` or `managers` leaves out: the reporting line would let a holder move
 * themselves or their manager, and the invite address decides who may sign in.
 */
const NARROW_WILDCARD_EXCLUDED: readonly string[] = ["managerId", "email"];

/** A wildcard grant's fields: every ordinary one, but on `self` or `managers` not the ones above. */
export function wildcardFields(scope: Scope): WritableFields {
  return scope === "self" || scope === "managers" ? { except: NARROW_WILDCARD_EXCLUDED } : "*";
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
