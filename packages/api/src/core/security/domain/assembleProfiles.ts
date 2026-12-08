import { z } from "zod";
import {
  type BuiltInProfile,
  type Grant,
  type ModuleProfile,
  PERMISSION_PROFILES,
  type PermissionObject,
  type PermissionProfile,
  type ProfileDefinition,
  type ProfileDefinitions,
  type RecordAction,
  type Scope,
} from "@broccoli/sdk/security";

import { isNamespacedBy } from "../../../utils";

/** A module of the build and what its manifest declares about permissions, unchecked. */
export interface GrantingModule {
  id: string;
  /** Its root grants, each naming the built-in profile it joins. */
  grants?: unknown;
  /** Its `permissions`: grants by built-in profile, and its own profiles. */
  permissions?: unknown;
  /** The permission objects of its record types; the ones named `<module id>.<name>` are its own. */
  objects?: readonly string[];
}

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
 * gets every action on `all` on each module's own objects, and `OWNER` holds the assembled Admin's
 * grants as well as its own. Throws, naming the module and the grant, a grant of the wrong shape,
 * for an unknown profile, keyed outside its module or twice, naming a field that is not the
 * module's own ordinary (`fields`) or sensitive (`sensitiveFields`) field on the grant's object,
 * updating sensitive fields without reading them, or reaching further than the profile's built-in
 * grants do; and, naming the profile, a module profile that is malformed, keyed outside its module
 * or twice, holds operations or grants on anything but the module's own objects.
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
  for (const module of modules) {
    const declarations = parseDeclarations(module);
    for (const { profile, ...grant } of declarations.grants) {
      checkGrant(module.id, profile, grant, { added, fields });
      added[profile].push(grant);
    }
    for (const declared of declarations.profiles) {
      checkProfile(module, declared, { declared: moduleProfiles, fields });
      const { key, label, description, grants } = declared;
      moduleProfiles[key] = { builtIn: false, label, description, grants, operations: [] };
    }
  }
  const withAdded = (profile: BuiltInProfile, grants: readonly Grant[]) => ({
    ...PERMISSION_PROFILES[profile],
    grants: [...grants, ...added[profile]],
  });
  const admin = withAdded("ADMIN", PERMISSION_PROFILES.ADMIN.grants);
  return {
    EMPLOYEE: withAdded("EMPLOYEE", PERMISSION_PROFILES.EMPLOYEE.grants),
    ADMIN: admin,
    OWNER: withAdded("OWNER", admin.grants),
    ...moduleProfiles,
  };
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
    throw new Error(`Module ${moduleId}: ${declared.name} must be a list of grants.`);
  }
  return declared.list.map((grant: unknown, index) => {
    const parsed = schema.safeParse(grant);
    if (parsed.success) return parsed.data;
    throw invalidShape(`Module ${moduleId}: grant ${keyOf(grant, index)}`, parsed.error, "grant");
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
  const rootGrants = parseGrants(
    module.id,
    { name: "grants", list: module.grants },
    grantSchema.extend({ profile: z.string() }),
  ) as ProfileGrant[];
  const { permissions } = module;
  if (permissions === undefined) return { grants: rootGrants, profiles: [] };
  if (typeof permissions !== "object" || permissions === null || Array.isArray(permissions)) {
    throw new Error(`Module ${module.id}: permissions must be an object.`);
  }
  const { grants = {}, profiles = [] } = permissions as { grants?: unknown; profiles?: unknown };
  if (typeof grants !== "object" || grants === null || Array.isArray(grants)) {
    throw new Error(`Module ${module.id}: permissions.grants must list grants by profile.`);
  }
  if (!Array.isArray(profiles)) {
    throw new Error(`Module ${module.id}: permissions.profiles must be a list of profiles.`);
  }
  const unknown = Object.keys(grants).find((profile) => !isBuiltIn(profile));
  if (unknown !== undefined) {
    throw new Error(
      `Module ${module.id}: permissions.grants names profile ${unknown}, which is not a built-in profile.`,
    );
  }
  return {
    grants: [
      ...rootGrants,
      ...Object.entries(grants).flatMap(([profile, list]) =>
        parseGrants(module.id, { name: `permissions.grants.${profile}`, list }, grantSchema).map(
          (grant) => ({ ...grant, profile }) as ProfileGrant,
        ),
      ),
    ],
    profiles: profiles.map((profile: unknown, index) => {
      const named = `Module ${module.id}: profile ${keyOf(profile, index)}`;
      if (typeof profile === "object" && profile !== null && "operations" in profile) {
        throw new Error(`${named} holds operations, which only built-in profiles hold.`);
      }
      const parsed = profileSchema.safeParse(profile);
      if (!parsed.success) throw invalidShape(named, parsed.error, "profile");
      return parsed.data as ModuleProfile;
    }),
  };
}

/** A declared item's key for errors, or its position when it has none. */
function keyOf(declared: unknown, index: number): string {
  const key = (declared as { key?: unknown } | null)?.key;
  return typeof key === "string" ? key : `#${index + 1}`;
}

/** Names the first property that does not parse, or `whole` when the item itself does not. */
function invalidShape(named: string, error: z.ZodError, whole: string): Error {
  const property = error.issues[0]!.path.join(".") || whole;
  return new Error(`${named} has an invalid ${property}.`);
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
  const named = `Module ${module.id}: profile ${profile.key}`;
  const name = profile.key.slice(module.id.length + 1);
  if (!isNamespacedBy(module.id, profile.key) || !/^[A-Z][A-Z0-9_]*$/.test(name)) {
    throw new Error(`${named} must be keyed ${module.id}.<NAME>, NAME in capitals.`);
  }
  if (Object.hasOwn(known.declared, profile.key)) {
    throw new Error(`${named} is declared twice.`);
  }
  const own = (module.objects ?? []).filter((object) => isNamespacedBy(module.id, object));
  const keys = new Set<string>();
  for (const grant of profile.grants) {
    const refuse = (reason: string) => new Error(`${named} grant ${grant.key} ${reason}.`);
    if (!grant.key.startsWith(`${module.id}.`) || grant.key === `${module.id}.`) {
      throw refuse(`must be keyed ${module.id}.<name>`);
    }
    if (keys.has(grant.key)) throw refuse("is declared twice");
    keys.add(grant.key);
    if (!own.includes(grant.object)) {
      throw refuse(`names object ${grant.object}, which is not one of the module's own objects`);
    }
    // The module owns the object, so its own profile may grant every ordinary field on it.
    checkGrantFields(module.id, grant, known.fields, refuse, { wildcardOrdinary: true });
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
  const refuse = (reason: string) => new Error(`Module ${moduleId}: grant ${grant.key} ${reason}.`);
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

/**
 * Refuses a grant naming fields that are not the module's own, or writing sensitive fields it cannot
 * read; `wildcardOrdinary` lets a module profile name every ordinary field of its own object.
 */
function checkGrantFields(
  moduleId: string,
  grant: Grant,
  fields: readonly GrantableField[],
  refuse: (reason: string) => Error,
  { wildcardOrdinary = false }: { wildcardOrdinary?: boolean } = {},
): void {
  const foreign = foreignField(moduleId, grant, fields, wildcardOrdinary);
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
  wildcardOrdinary: boolean,
): { id: string; kind: "ordinary" | "sensitive" } | null {
  const isOwn = (fieldId: string, sensitive: boolean) =>
    fields.some(
      (field) =>
        field.id === fieldId &&
        field.module === moduleId &&
        field.object === grant.object &&
        field.sensitive === sensitive,
    );
  const ordinary = ordinaryFieldNames(grant, wildcardOrdinary).find((id) => !isOwn(id, false));
  if (ordinary !== undefined) return { id: ordinary, kind: "ordinary" };
  const sensitive = (grant.sensitiveFields ?? []).find((id) => !isOwn(id, true));
  return sensitive === undefined ? null : { id: sensitive, kind: "sensitive" };
}

/** The ordinary field ids the grant names; `"*"` names none when the grant may reach every one. */
function ordinaryFieldNames(grant: Grant, wildcardOrdinary: boolean): readonly string[] {
  if (grant.fields === undefined) return [];
  if (grant.fields === "*") return wildcardOrdinary ? [] : ["*"];
  return grant.fields;
}
