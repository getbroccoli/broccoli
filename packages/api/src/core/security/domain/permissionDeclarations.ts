import { z } from "zod";
import {
  type BuiltInProfile,
  type Grant,
  type ModuleProfile,
  PERMISSION_PROFILES,
  type RecordAction,
  type Scope,
} from "@getbroccoli/sdk/security";

import { checkEach, collectProblems, moduleProblem } from "../../../utils";
import { type GrantingModule, invalidShape, keyOf } from "./declaredOperations";

/**
 * The module's grants, its root ones and its `permissions.grants` by built-in profile in one list,
 * and its profiles, each shaped as declared.
 */
export function parseDeclarations(module: GrantingModule): {
  grants: ProfileGrant[];
  profiles: ModuleProfile[];
} {
  const problems = collectProblems();
  const rootGrants =
    problems.check(
      () =>
        parseGrants(
          module.id,
          { name: "grants", list: module.grants },
          grantSchema.extend({ profile: z.string() }),
        ) as ProfileGrant[],
    ) ?? [];
  const { permissions } = module;
  if (permissions === undefined) {
    problems.throwIfAny();
    return { grants: rootGrants, profiles: [] };
  }
  const { grants, profiles } = problems.need(() => permissionsShape(module.id, permissions));
  const profileGrants = problems.check(() =>
    checkEach(Object.entries(grants), ([profile, list]) =>
      parseGrants(module.id, { name: `permissions.grants.${profile}`, list }, grantSchema).map(
        (grant) => ({ ...grant, profile }) as ProfileGrant,
      ),
    ).flat(),
  );
  const parsedProfiles = problems.check(() =>
    checkEach(profiles, (profile, index) => {
      const named = `profile ${keyOf(profile, index)}`;
      if (typeof profile === "object" && profile !== null && "operations" in profile) {
        throw moduleProblem(
          module.id,
          `${named} holds operations, which only built-in profiles hold`,
        );
      }
      refuseProfileOnlyRecords(module.id, profile);
      const parsed = profileSchema.safeParse(profile);
      if (!parsed.success) throw invalidShape(module.id, named, parsed.error, "profile");
      return parsed.data as ModuleProfile;
    }),
  );
  problems.throwIfAny();
  return { grants: [...rootGrants, ...profileGrants!], profiles: parsedProfiles! };
}

/** The scopes each scope reaches all records of: a report scope its narrower one, `all` every one. */
export const COVERED: Record<Scope, readonly string[]> = {
  self: ["self"],
  direct_reports: ["direct_reports"],
  all_reports: ["all_reports", "direct_reports"],
  managers: ["managers"],
  all: ["self", "direct_reports", "all_reports", "managers", "all"],
};

/** Every action a grant may give; typed as a record, so a new action cannot be left out. */
export const ACTIONS: Record<RecordAction, true> = {
  create: true,
  read: true,
  update: true,
  delete: true,
  act_as: true,
};

// Profiles and objects are checked below; actions and scopes here, as grants on a module's own objects skip the built-in check.
const grantSchema = z.object({
  key: z.string(),
  object: z.string(),
  actions: z.array(z.enum(Object.keys(ACTIONS) as RecordAction[])).min(1),
  scope: z.enum(Object.keys(COVERED) as Scope[]),
  fields: z.union([z.array(z.string()), z.literal("*")]).optional(),
  sensitiveFields: z.array(z.string()).optional(),
});

const profileSchema = z.object({
  key: z.string(),
  label: z.string().min(1),
  description: z.string().min(1),
  grants: z.array(grantSchema),
});

/** A grant with the profile it joins as declared, which may be no built-in one. */
type ProfileGrant = Grant & { profile: string };

export function isBuiltIn(profile: string): profile is BuiltInProfile {
  return Object.hasOwn(PERMISSION_PROFILES, profile);
}

/** A list of grants in its manifest's shape; throws, naming the module and the grant, on any other. */
function parseGrants<Parsed>(
  moduleId: string,
  declared: { name: string; list: unknown },
  schema: z.ZodType<Parsed>,
): Parsed[] {
  if (declared.list === undefined) return [];
  if (!Array.isArray(declared.list)) {
    throw moduleProblem(moduleId, `${declared.name} must be a list of grants`);
  }
  return checkEach(declared.list as unknown[], (grant, index) => {
    refuseOnlyRecords(moduleId, grant, index);
    const parsed = schema.safeParse(grant);
    if (parsed.success) return parsed.data;
    throw invalidShape(moduleId, `grant ${keyOf(grant, index)}`, parsed.error, "grant");
  });
}

/**
 * Refuses a module grant narrowed by `onlyRecords`, before `grantSchema` strips it: only core
 * registers record properties.
 */
function refuseOnlyRecords(moduleId: string, grant: unknown, index: number): void {
  if (typeof grant === "object" && grant !== null && "onlyRecords" in grant) {
    throw moduleProblem(
      moduleId,
      `grant ${keyOf(grant, index)} narrows records by onlyRecords, which modules may not`,
    );
  }
}

/** Refuses the same narrowing in a module profile's grants, which `profileSchema` would strip. */
function refuseProfileOnlyRecords(moduleId: string, profile: unknown): void {
  const grants = (profile as { grants?: unknown } | null)?.grants;
  if (!Array.isArray(grants)) return;
  for (const [index, grant] of grants.entries()) refuseOnlyRecords(moduleId, grant, index);
}

/** The shape of `permissions`: grants by built-in profile and a list of profiles. */
function permissionsShape(
  moduleId: string,
  permissions: unknown,
): { grants: Record<string, unknown>; profiles: unknown[] } {
  if (typeof permissions !== "object" || permissions === null || Array.isArray(permissions)) {
    throw moduleProblem(moduleId, `permissions must be an object`);
  }
  const { grants = {}, profiles = [] } = permissions as { grants?: unknown; profiles?: unknown };
  if (typeof grants !== "object" || grants === null || Array.isArray(grants)) {
    throw moduleProblem(moduleId, `permissions.grants must list grants by profile`);
  }
  if (!Array.isArray(profiles)) {
    throw moduleProblem(moduleId, `permissions.profiles must be a list of profiles`);
  }
  const unknown = Object.keys(grants).find((profile) => !isBuiltIn(profile));
  if (unknown !== undefined) {
    throw moduleProblem(
      moduleId,
      `permissions.grants names profile ${unknown}, which is not a built-in profile`,
    );
  }
  return { grants: grants as Record<string, unknown>, profiles };
}
