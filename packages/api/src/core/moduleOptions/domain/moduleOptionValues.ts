import { invalidInput, type FieldError } from "@getbroccoli/sdk";

import type { DeclaredModuleOption, DeclaredModuleOptions } from "./moduleOptionsDeclaration";

/** Options' values by key: text as a string, a whole number as a number. */
export type ModuleOptionValueMap = Readonly<Record<string, string | number>>;

/**
 * The values a person asked to change, checked against the module's declaration; refuses, per
 * option, an unknown key or a value the option does not allow.
 */
export function parseModuleOptionValues(
  declared: DeclaredModuleOptions,
  input: unknown,
): ModuleOptionValueMap {
  if (!isPlainObject(input)) {
    throw invalidInput([{ field: "values", code: "invalid" }]);
  }
  const errors: FieldError[] = [];
  for (const [key, value] of Object.entries(input)) {
    const option = declared.options.find((declaredOption) => declaredOption.key === key);
    const code = option ? moduleOptionValueRefusal(option, value) : "unknown";
    if (code !== null) errors.push({ field: key, code });
  }
  if (errors.length > 0) throw invalidInput(errors);
  return input as ModuleOptionValueMap;
}

/**
 * Every option's value: the stored one, or its default when never changed or when the stored one
 * no longer passes the declaration, which `ignored` names.
 */
export function currentModuleOptionValues(
  declared: DeclaredModuleOptions,
  stored: unknown,
): { values: ModuleOptionValueMap; ignored: string[] } {
  const saved = isPlainObject(stored) ? stored : {};
  const ignored: string[] = [];
  const values = declared.options.map((option) => {
    if (!Object.hasOwn(saved, option.key)) return [option.key, option.default] as const;
    const value = saved[option.key];
    if (moduleOptionValueRefusal(option, value) === null)
      return [option.key, value as string | number] as const;
    ignored.push(option.key);
    return [option.key, option.default] as const;
  });
  return { values: Object.fromEntries(values), ignored };
}

/** Why the option does not allow `value`, as a field error code, or null when it does. */
export function moduleOptionValueRefusal(
  option: DeclaredModuleOption,
  value: unknown,
): string | null {
  if (option.kind === "text") {
    // Postgres JSON refuses NUL and lone surrogates, and no control character fits a one-line field.
    if (typeof value !== "string" || !value.isWellFormed() || /\p{Cc}/u.test(value)) {
      return "invalid";
    }
    // Before the pattern, so it never runs on more text than the option holds.
    if (value.length > option.maxLength) return "too_long";
    return option.pattern === null || anchoredPattern(option.pattern).test(value)
      ? null
      : "invalid";
  }
  if (typeof value !== "number" || !Number.isFinite(value)) return "invalid";
  if (!Number.isInteger(value)) return "not_integer";
  if (value < (option.min ?? MIN_OPTION_INTEGER)) return "too_small";
  if (value > (option.max ?? MAX_OPTION_INTEGER)) return "too_large";
  return null;
}

/** The largest and smallest whole number GraphQL's `Int` carries. */
export const MAX_OPTION_INTEGER = 2_147_483_647;
export const MIN_OPTION_INTEGER = -2_147_483_648;

/** A module's pattern matching the whole value. */
export function anchoredPattern(pattern: string): RegExp {
  return new RegExp(`^(?:${pattern})$`, "u");
}

/** The longest refusal reason a module's text shows; a longer one is cut. */
const MAX_REASON_LENGTH = 300;

/** A module's refusal as people read it: without control characters, trimmed and bounded. */
export function moduleRefusalReason(reason: string): string {
  const visible = [...reason.replace(/\p{Cc}/gu, "").trim()].slice(0, MAX_REASON_LENGTH).join("");
  return visible || "This module refused the change.";
}

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}
