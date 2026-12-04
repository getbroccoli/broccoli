import { z } from "zod";
import {
  type Grant,
  PERMISSION_PROFILES,
  type PermissionObject,
  type PermissionProfile,
  type ProfileDefinitions,
  type RecordAction,
  type Scope,
} from "@broccoli/sdk/security";

import { isNamespacedBy } from "../../../utils";

/** A module of the build and the grants its manifest adds, unchecked. */
export interface GrantingModule {
  id: string;
  grants?: unknown;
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
 * The built-in profiles with every module's grants added: `OWNER` holds the assembled Admin's
 * grants as well as its own. Throws, naming the module and the grant, a grant of the wrong shape,
 * for an unknown profile, keyed outside its module or twice, naming a field that is not the
 * module's own ordinary (`fields`) or sensitive (`sensitiveFields`) field on the grant's object,
 * updating sensitive fields without reading them, or reaching further than the profile's built-in
 * grants do.
 */
export function assembleProfiles(
  modules: readonly GrantingModule[],
  fields: readonly GrantableField[],
): ProfileDefinitions {
  const added: Record<PermissionProfile, Grant[]> = { EMPLOYEE: [], ADMIN: [], OWNER: [] };
  for (const module of modules) {
    for (const { profile, ...grant } of parseGrants(module)) {
      checkGrant(module.id, profile, grant, { added, fields });
      added[profile].push(grant);
    }
  }
  const withAdded = (profile: PermissionProfile, grants: readonly Grant[]) => ({
    ...PERMISSION_PROFILES[profile],
    grants: [...grants, ...added[profile]],
  });
  const admin = withAdded("ADMIN", PERMISSION_PROFILES.ADMIN.grants);
  return {
    EMPLOYEE: withAdded("EMPLOYEE", PERMISSION_PROFILES.EMPLOYEE.grants),
    ADMIN: admin,
    OWNER: withAdded("OWNER", admin.grants),
  };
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
const moduleGrantSchema = z.object({
  profile: z.string(),
  key: z.string(),
  object: z.string(),
  actions: z.array(z.enum(Object.keys(ACTIONS) as RecordAction[])).min(1),
  scope: z.enum(Object.keys(COVERED) as Scope[]),
  fields: z.union([z.array(z.string()), z.literal("*")]).optional(),
  sensitiveFields: z.array(z.string()).optional(),
});

/** The module's grants in its manifest's shape; throws, naming the module and the grant, on any other. */
function parseGrants(module: GrantingModule): (Grant & { profile: PermissionProfile })[] {
  if (module.grants === undefined) return [];
  if (!Array.isArray(module.grants)) {
    throw new Error(`Module ${module.id}: grants must be a list of grants.`);
  }
  return module.grants.map((grant: unknown, index) => {
    const parsed = moduleGrantSchema.safeParse(grant);
    if (parsed.success) return parsed.data as Grant & { profile: PermissionProfile };
    const rawKey = (grant as { key?: unknown } | null)?.key;
    const named = typeof rawKey === "string" ? rawKey : `#${index + 1}`;
    const property = parsed.error.issues[0]!.path.join(".") || "grant";
    throw new Error(`Module ${module.id}: grant ${named} has an invalid ${property}.`);
  });
}

function checkGrant(
  moduleId: string,
  profile: PermissionProfile,
  grant: Grant,
  known: {
    added: Record<PermissionProfile, readonly Grant[]>;
    fields: readonly GrantableField[];
  },
): void {
  const refuse = (reason: string) => new Error(`Module ${moduleId}: grant ${grant.key} ${reason}.`);
  if (!Object.hasOwn(PERMISSION_PROFILES, profile)) {
    throw refuse(`names profile ${profile}, which is not a permission profile`);
  }
  if (!grant.key.startsWith(`${moduleId}.`) || grant.key === `${moduleId}.`) {
    throw refuse(`must be keyed ${moduleId}.<name>`);
  }
  const builtIn = PERMISSION_PROFILES[profile].grants;
  const holds = (grants: readonly Grant[]) => grants.some(({ key }) => key === grant.key);
  // The owner holds Admin's grants too, so a key is taken across both.
  const sharing: PermissionProfile[] = profile === "EMPLOYEE" ? ["EMPLOYEE"] : ["ADMIN", "OWNER"];
  const holder = holds(builtIn) ? profile : sharing.find((one) => holds(known.added[one]));
  if (holder) throw refuse(`is already a grant of ${holder}`);
  const foreign = foreignField(moduleId, grant, known.fields);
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

/** The first field the grant names that is not the module's own of the kind its list takes on the grant's object. */
function foreignField(
  moduleId: string,
  grant: Grant,
  fields: readonly GrantableField[],
): { id: string; kind: "ordinary" | "sensitive" } | null {
  const isOwn = (fieldId: string, sensitive: boolean) =>
    fields.some(
      (field) =>
        field.id === fieldId &&
        field.module === moduleId &&
        field.object === grant.object &&
        field.sensitive === sensitive,
    );
  const ordinary = (grant.fields === "*" ? ["*"] : (grant.fields ?? [])).find(
    (id) => !isOwn(id, false),
  );
  if (ordinary !== undefined) return { id: ordinary, kind: "ordinary" };
  const sensitive = (grant.sensitiveFields ?? []).find((id) => !isOwn(id, true));
  return sensitive === undefined ? null : { id: sensitive, kind: "sensitive" };
}
