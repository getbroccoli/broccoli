import { z } from "zod";
import type { ModuleOptionsContribution } from "@getbroccoli/sdk/module";

import type { Tx } from "@getbroccoli/sdk/db";
import type { SecurityContext } from "@getbroccoli/sdk/security";

import {
  anchoredPattern,
  MAX_OPTION_INTEGER,
  MIN_OPTION_INTEGER,
  moduleOptionValueRefusal,
  type ModuleOptionValueMap,
} from "./moduleOptionValues";

/** A module's options as core checked them at start, in the order the module declares them. */
export interface DeclaredModuleOptions {
  moduleId: string;
  label: string;
  options: readonly DeclaredModuleOption[];
  /** The module's own profiles whose holders may change its options, besides admins. */
  changedBy: readonly string[];
  refuseChange?: (
    tx: Tx,
    change: { previous: ModuleOptionValueMap; next: ModuleOptionValueMap },
  ) => Promise<string | null>;
}

export type DeclaredModuleOption = DeclaredTextModuleOption | DeclaredIntegerModuleOption;

export interface DeclaredTextModuleOption {
  key: string;
  kind: "text";
  label: string;
  description: string | null;
  pattern: string | null;
  maxLength: number;
  default: string;
}

export interface DeclaredIntegerModuleOption {
  key: string;
  kind: "integer";
  label: string;
  description: string | null;
  min: number | null;
  max: number | null;
  default: number;
}

/**
 * The declaring modules' options by module id; throws, naming the module and the option, on a
 * declaration that would let a person save a value it cannot read back.
 */
export function parseModuleOptionDeclarations(
  modules: readonly {
    id: string;
    options?: ModuleOptionsContribution;
    /** The keys of the profiles the module declares. */
    profiles: readonly string[];
  }[],
): ReadonlyMap<string, DeclaredModuleOptions> {
  return new Map(
    modules.flatMap(({ id, options, profiles }) =>
      options ? [[id, parseModule(id, options, profiles)] as const] : [],
    ),
  );
}

/** Whether the caller may change the module's options: an admin, or a holder of a profile it names. */
export function mayChangeModuleOptions(
  ctx: SecurityContext,
  declared: DeclaredModuleOptions,
): boolean {
  return (
    ctx.can("MANAGE_MODULE_OPTIONS") ||
    declared.changedBy.some((profile) => ctx.user?.permissionProfiles.includes(profile) === true)
  );
}

/** Enough for Settings to stay one screen; a module needing more splits them by purpose first. */
const MAX_OPTIONS = 20;
/** A lowercase letter, then letters or digits: 40 in all. */
const OPTION_KEY = /^[a-z][A-Za-z0-9]{0,39}$/;
/** The most a text option holds, and what it holds when the module names no limit. */
const MAX_TEXT_LENGTH = 200;

const visibleText = (max: number) =>
  z
    .string()
    .min(1)
    .max(max)
    .regex(/^\P{Cc}*$/u);
const optionInteger = z.number().int().min(MIN_OPTION_INTEGER).max(MAX_OPTION_INTEGER);
const moduleLabel = visibleText(60);

const optionSchema = z.discriminatedUnion("kind", [
  z.object({
    kind: z.literal("text"),
    label: visibleText(60),
    description: visibleText(200)
      .nullish()
      .transform((value) => value ?? null),
    pattern: z
      .string()
      .min(1)
      .max(500)
      .nullish()
      .transform((value) => value ?? null),
    maxLength: z.number().int().min(1).max(MAX_TEXT_LENGTH).default(MAX_TEXT_LENGTH),
    default: z.string(),
  }),
  z.object({
    kind: z.literal("integer"),
    label: visibleText(60),
    description: visibleText(200)
      .nullish()
      .transform((value) => value ?? null),
    min: optionInteger.nullish().transform((value) => value ?? null),
    max: optionInteger.nullish().transform((value) => value ?? null),
    default: optionInteger,
  }),
]);

function parseModule(
  moduleId: string,
  contribution: ModuleOptionsContribution,
  profiles: readonly string[],
): DeclaredModuleOptions {
  if (!moduleLabel.safeParse(contribution.label).success) {
    throw refusal(moduleId, "options have an invalid label");
  }
  const entries = Object.entries(contribution.declared);
  if (entries.length > MAX_OPTIONS) {
    throw refusal(moduleId, `declares more than ${MAX_OPTIONS} options`);
  }
  // Spread, so a hole reads as undefined instead of being skipped.
  const changedBy = [...(contribution.changedBy ?? [])];
  if (changedBy.some((profile) => typeof profile !== "string")) {
    throw refusal(moduleId, "options have an invalid changedBy");
  }
  const stranger = changedBy.find((profile) => !profiles.includes(profile));
  if (stranger !== undefined) {
    throw refusal(
      moduleId,
      `options name ${stranger} in changedBy, which is not a profile this module declares`,
    );
  }
  return {
    moduleId,
    label: contribution.label,
    options: entries.map(([key, declaration]) => parseOption(moduleId, key, declaration)),
    changedBy,
    refuseChange: contribution.refuseChange?.bind(contribution),
  };
}

function parseOption(moduleId: string, key: string, declaration: unknown): DeclaredModuleOption {
  const optionRefusal = (reason: string) => refusal(moduleId, `option ${key} ${reason}`);
  if (!OPTION_KEY.test(key)) {
    throw optionRefusal("must be keyed with a lowercase letter, then at most 39 letters or digits");
  }
  const parsed = optionSchema.safeParse(declaration);
  if (!parsed.success) {
    // A wrong kind fails the union before any of its members, with no path.
    const property = parsed.error.issues[0]!.path.join(".") || "kind";
    throw optionRefusal(`has an invalid ${property}`);
  }
  const option = { key, ...parsed.data };
  if (option.kind === "text" && option.pattern !== null && !compiles(option.pattern)) {
    throw optionRefusal("has a pattern that does not compile");
  }
  if (
    option.kind === "integer" &&
    option.min !== null &&
    option.max !== null &&
    option.min > option.max
  ) {
    throw optionRefusal("has a min above its max");
  }
  if (moduleOptionValueRefusal(option, option.default) !== null) {
    throw optionRefusal("has a default that breaks its own rules");
  }
  return option;
}

/** Compiles alone too, so its anchoring group cannot be closed from inside it. */
function compiles(pattern: string): boolean {
  try {
    new RegExp(pattern, "u");
    anchoredPattern(pattern);
    return true;
  } catch {
    return false;
  }
}

/** An error naming the declaring module, as every refused declaration reads. */
function refusal(moduleId: string, reason: string): Error {
  return new Error(`Module ${moduleId}: ${reason}.`);
}
