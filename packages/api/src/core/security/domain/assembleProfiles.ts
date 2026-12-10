import { z } from "zod";
import {
  type BuiltInProfile,
  type Grant,
  type ModuleProfile,
  type Operation,
  PERMISSION_PROFILES,
  type PermissionObject,
  type PermissionProfile,
  type ProfileDefinition,
  type ProfileDefinitions,
  type RecordAction,
  type Scope,
} from "@getbroccoli/sdk/security";

import { checkEach, collectProblems, isNamespacedBy, moduleProblem } from "../../../utils";
import { declaredOperations, type GrantingModule, invalidShape, keyOf } from "./declaredOperations";

export { declaredOperations };

/** A custom field as a grant may name it: its module, the permission object of its records, and whether it is sensitive. */
export interface GrantableField {
  id: string;
  module: string;
  /** Null on records no permission object covers, such as tasks. */
  object: PermissionObject | null;
  sensitive: boolean;
}

/**
 * The built-in profiles with every module's grants added, then the modules' own profiles: `ADMIN`
 * gets every action on `all` on each module's own objects and every declared operation, and `OWNER`
 * holds the assembled Admin's grants and operations as well as its own. Throws, naming the module
 * and the grant, a grant of the wrong shape, for an unknown profile, keyed outside its module or
 * twice, naming a field that is not the module's own ordinary (`fields`) or sensitive
 * (`sensitiveFields`) field on the grant's object, updating sensitive fields without reading them,
 * or reaching further than the profile's built-in grants do; and, naming the module and the key, an
 * operation keyed outside its module, declared twice, or without a label or description; and,
 * naming the profile, a module profile that is malformed, keyed outside its module or twice, holds
 * operations or grants on anything but the module's own objects.
 */
export function assembleProfiles(
  modules: readonly GrantingModule[],
  fields: readonly GrantableField[],
): ProfileDefinitions {
  const added: Record<BuiltInProfile, Grant[]> = {
    EMPLOYEE: [],
    ADMIN: modules.flatMap(({ id, objects = [] }) => adminGrants(id, objects)),
    OWNER: [],
  };
  const moduleProfiles: Record<PermissionProfile, ProfileDefinition> = {};
  const problems = collectProblems();
  problems.check(() =>
    checkEach(modules, (module) => {
      const declarations = parseDeclarations(module);
      const ofModule = collectProblems();
      ofModule.check(() =>
        checkEach(declarations.grants, ({ profile, ...grant }) => {
          checkGrant(module.id, profile, grant, { added, fields });
          added[profile].push(grant);
        }),
      );
      ofModule.check(() =>
        checkEach(declarations.profiles, (declared) => {
          checkProfile(module, declared, { declared: moduleProfiles, fields });
          const { key, label, description, grants } = declared;
          moduleProfiles[key] = { builtIn: false, label, description, grants, operations: [] };
        }),
      );
      ofModule.throwIfAny();
    }),
  );
  const operations = problems.need(() => declaredOperations(modules));
  problems.throwIfAny();
  const adminOperations = [
    ...PERMISSION_PROFILES.ADMIN.operations,
    ...operations.map(({ key }) => key),
  ];
  const withAdded = (
    profile: BuiltInProfile,
    grants: readonly Grant[],
    operations: readonly Operation[],
  ) => ({
    ...PERMISSION_PROFILES[profile],
    grants: [...grants, ...added[profile]],
    operations,
  });
  const admin = withAdded("ADMIN", PERMISSION_PROFILES.ADMIN.grants, adminOperations);
  return {
    EMPLOYEE: withAdded(
      "EMPLOYEE",
      PERMISSION_PROFILES.EMPLOYEE.grants,
      PERMISSION_PROFILES.EMPLOYEE.operations,
    ),
    ADMIN: admin,
    OWNER: withAdded("OWNER", admin.grants, ownerOperations(adminOperations)),
    ...moduleProfiles,
  };
}

/** The owner's operations: the admin's, plus those only code gives the owner. */
function ownerOperations(admin: readonly Operation[]): Operation[] {
  const adminCode = PERMISSION_PROFILES.ADMIN.operations;
  return [
    ...admin,
    ...PERMISSION_PROFILES.OWNER.operations.filter((operation) => !adminCode.includes(operation)),
  ];
}

/** Every action on `all` on each of the module's own objects, once each. */
function adminGrants(moduleId: string, objects: readonly string[]): Grant[] {
  const own = new Set(objects.filter((object) => isNamespacedBy(moduleId, object)));
  return [...own].map((object) => ({
    key: `${object}.manage.all`,
    object: object as PermissionObject,
    actions: Object.keys(ACTIONS) as RecordAction[],
    scope: "all",
    fields: "*",
  }));
}

/** The scopes each scope reaches all records of: a report scope its narrower one, `all` every one. */
const COVERED: Record<Scope, readonly string[]> = {
  self: ["self"],
  direct_reports: ["direct_reports"],
  all_reports: ["all_reports", "direct_reports"],
  managers: ["managers"],
  all: ["self", "direct_reports", "all_reports", "managers", "all"],
};

/** Every action a grant may give; typed as a record, so a new action cannot be left out. */
const ACTIONS: Record<RecordAction, true> = {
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
    const parsed = schema.safeParse(grant);
    if (parsed.success) return parsed.data;
    throw invalidShape(moduleId, `grant ${keyOf(grant, index)}`, parsed.error, "grant");
  });
}

/**
 * The module's grants, its root ones and its `permissions.grants` by built-in profile in one list,
 * and its profiles, each shaped as declared.
 */
function parseDeclarations(module: GrantingModule): {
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
      const parsed = profileSchema.safeParse(profile);
      if (!parsed.success) throw invalidShape(module.id, named, parsed.error, "profile");
      return parsed.data as ModuleProfile;
    }),
  );
  problems.throwIfAny();
  return { grants: [...rootGrants, ...profileGrants!], profiles: parsedProfiles! };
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

/** Refuses a module profile keyed outside its module or twice, or granting on anything but the module's own objects. */
function checkProfile(
  module: GrantingModule,
  profile: ModuleProfile,
  known: {
    declared: Readonly<Record<PermissionProfile, ProfileDefinition>>;
    fields: readonly GrantableField[];
  },
): void {
  const named = `profile ${profile.key}`;
  const name = profile.key.slice(module.id.length + 1);
  if (!isNamespacedBy(module.id, profile.key) || !/^[A-Z][A-Z0-9_]*$/.test(name)) {
    throw moduleProblem(module.id, `${named} must be keyed ${module.id}.<NAME>, NAME in capitals`);
  }
  if (Object.hasOwn(known.declared, profile.key)) {
    throw moduleProblem(module.id, `${named} is declared twice`);
  }
  const own = (module.objects ?? []).filter((object) => isNamespacedBy(module.id, object));
  const keys = new Set<string>();
  for (const grant of profile.grants) {
    const refuse = (reason: string) =>
      moduleProblem(module.id, `${named} grant ${grant.key} ${reason}`);
    if (!grant.key.startsWith(`${module.id}.`) || grant.key === `${module.id}.`) {
      throw refuse(`must be keyed ${module.id}.<name>`);
    }
    if (keys.has(grant.key)) throw refuse("is declared twice");
    keys.add(grant.key);
    if (!own.includes(grant.object)) {
      throw refuse(`names object ${grant.object}, which is not one of the module's own objects`);
    }
    // Its own object has fields core's catalog never lists, so its profile may give every one of them.
    checkGrantFields(module.id, grant, known.fields, refuse, true);
  }
}

function checkGrant(
  moduleId: string,
  profile: string,
  grant: Grant,
  known: {
    added: Record<BuiltInProfile, readonly Grant[]>;
    fields: readonly GrantableField[];
  },
): asserts profile is BuiltInProfile {
  const refuse = (reason: string) => moduleProblem(moduleId, `grant ${grant.key} ${reason}`);
  if (!isBuiltIn(profile)) {
    throw refuse(`names profile ${profile}, which is not a built-in profile`);
  }
  if (!grant.key.startsWith(`${moduleId}.`) || grant.key === `${moduleId}.`) {
    throw refuse(`must be keyed ${moduleId}.<name>`);
  }
  const builtIn = PERMISSION_PROFILES[profile].grants;
  const holds = (grants: readonly Grant[]) => grants.some(({ key }) => key === grant.key);
  // The owner holds Admin's grants too, so a key is taken across both.
  const sharing: BuiltInProfile[] = profile === "EMPLOYEE" ? ["EMPLOYEE"] : ["ADMIN", "OWNER"];
  const holder = holds(builtIn) ? profile : sharing.find((one) => holds(known.added[one]));
  if (holder) throw refuse(`is already a grant of ${holder}`);
  checkGrantFields(moduleId, grant, known.fields, refuse);
  // A module owns its objects, so no built-in grant bounds what it gives on them.
  if (isNamespacedBy(moduleId, grant.object)) return;
  const beyond = grant.actions.find(
    (action) =>
      !builtIn.some(
        (held) =>
          held.object === grant.object &&
          held.actions.includes(action) &&
          COVERED[held.scope].includes(grant.scope),
      ),
  );
  if (beyond !== undefined) {
    throw refuse(
      `gives ${beyond} on ${grant.object} with scope ${grant.scope}, beyond what ${profile} holds`,
    );
  }
}

function isBuiltIn(profile: string): profile is BuiltInProfile {
  return Object.hasOwn(PERMISSION_PROFILES, profile);
}

/** Refuses a grant naming fields that are not the module's own, or writing sensitive fields it cannot read; `everyField` allows `"*"` for every ordinary field of the module's own object. */
function checkGrantFields(
  moduleId: string,
  grant: Grant,
  fields: readonly GrantableField[],
  refuse: (reason: string) => Error,
  everyField = false,
): void {
  const foreign = foreignField(moduleId, grant, fields, everyField);
  if (foreign) {
    throw refuse(
      `names field ${foreign.id}, which is not one of its own ${foreign.kind} fields on ${grant.object}`,
    );
  }
  // A writer who could not read the field would learn its value from whether a write changed it.
  if (
    grant.sensitiveFields?.length &&
    grant.actions.includes("update") &&
    !grant.actions.includes("read")
  ) {
    throw refuse("updates sensitive fields without reading them");
  }
}

/** The first field the grant names that is not the module's own of the kind its list takes on the grant's object. */
function foreignField(
  moduleId: string,
  grant: Grant,
  fields: readonly GrantableField[],
  everyField: boolean,
): { id: string; kind: "ordinary" | "sensitive" } | null {
  const isOwn = (fieldId: string, sensitive: boolean) =>
    fields.some(
      (field) =>
        field.id === fieldId &&
        field.module === moduleId &&
        field.object === grant.object &&
        field.sensitive === sensitive,
    );
  const ordinaryFields = grant.fields === "*" ? (everyField ? [] : ["*"]) : (grant.fields ?? []);
  const ordinary = ordinaryFields.find((id) => !isOwn(id, false));
  if (ordinary !== undefined) return { id: ordinary, kind: "ordinary" };
  const sensitive = (grant.sensitiveFields ?? []).find((id) => !isOwn(id, true));
  return sensitive === undefined ? null : { id: sensitive, kind: "sensitive" };
}
