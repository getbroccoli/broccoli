import { randomUUID } from "node:crypto";

import { ApplicationError, invalidInput } from "@broccoli/sdk";
import type { Orm } from "@broccoli/sdk/db";
import type { ModuleDependencies } from "@broccoli/sdk/module";
import type {
  BuiltInProfile,
  ProfileDefinitions,
  RecordAction,
  SecurityContext,
} from "@broccoli/sdk/security";

import {
  mergeProfileDefinitions,
  parseCustomGrants,
  permissionProfilesRepository,
  type PermissionCatalog,
  type StoredGrant,
  type StoredPermissionProfile,
} from "../../../core/security";

/** A permission profile the advanced editor lists and changes. */
export interface EditableProfile {
  key: string;
  label: string;
  description: string | null;
  builtIn: boolean;
  active: boolean;
  grants: StoredGrant[];
  /** The version a save carries back; a built-in profile kept as code never changes. */
  updatedAt: string;
}

/** Creating and changing the workspace's permission profiles. */
export interface PermissionProfileService {
  /** Needs MANAGE_PERMISSIONS. Built-in profiles first (EMPLOYEE, ADMIN, OWNER, as code), then module profiles, then custom ones by label. */
  readProfiles(ctx: SecurityContext): Promise<EditableProfile[]>;
  /** What the grid offers: every permission object with the actions it supports. Needs MANAGE_PERMISSIONS. */
  readObjects(ctx: SecurityContext): Promise<{ object: string; actions: RecordAction[] }[]>;
  /** Needs MANAGE_PERMISSIONS and the caller's own identity. Creates an active custom profile with its grants. */
  createProfile(
    ctx: SecurityContext,
    input: { label: string; description?: string; grants?: unknown },
  ): Promise<EditableProfile>;
  /** Needs MANAGE_PERMISSIONS and the caller's own identity. Replaces a custom profile's label, description and the grants on objects the editor offers, and keeps its grants on objects it no longer offers, in one transaction. */
  saveProfile(
    ctx: SecurityContext,
    input: {
      key: string;
      updatedAt: string;
      label: string;
      description?: string;
      grants: unknown;
    },
  ): Promise<EditableProfile>;
}

const BUILT_IN_LABELS: Record<BuiltInProfile, string> = {
  EMPLOYEE: "Employee",
  ADMIN: "Admin",
  OWNER: "Owner",
};

/** The version shown for a profile that lives in code; saving it is refused, so it never changes. */
const CODE_UPDATED_AT = "1970-01-01T00:00:00.000Z";

export function createPermissionProfileService({
  orm,
  transact,
  logger,
  profiles: definitions,
}: Pick<ModuleDependencies, "orm" | "transact" | "logger"> & {
  /** The built-in and module profiles, which stored custom profiles join at read time. */
  profiles: ProfileDefinitions;
}): PermissionProfileService {
  const catalog = permissionCatalog(definitions);
  return {
    async readProfiles(ctx) {
      ctx.require("MANAGE_PERMISSIONS");
      return readProfiles(orm, definitions);
    },

    // eslint-disable-next-line @typescript-eslint/require-await -- refusals reject, as callers await them.
    async readObjects(ctx) {
      ctx.require("MANAGE_PERMISSIONS");
      return Object.entries(catalog).map(([object, { actions }]) => ({
        object,
        actions: [...actions],
      }));
    },

    async createProfile(ctx, { label, description, grants }) {
      ctx.require("MANAGE_PERMISSIONS");
      ctx.requireOwnIdentity();
      const trimmed = label.trim();
      assertLabelAvailable(definitions, trimmed);
      const key = `custom.${randomUUID()}`;
      const profile = await permissionProfilesRepository(orm).insert({
        key,
        label: trimmed,
        description: description ?? null,
        added: grants === undefined ? [] : grantsToStore(grants, catalog),
      });
      logger.info(
        { profileKey: key, grantCount: profile.added.length },
        "Created a custom permission profile",
      );
      return storedProfile(profile);
    },

    async saveProfile(ctx, input) {
      ctx.require("MANAGE_PERMISSIONS");
      ctx.requireOwnIdentity();
      const { key } = input;
      if (Object.hasOwn(definitions, key)) {
        throw invalidInput([{ field: "key", code: "not_allowed" }]);
      }
      const stored = await permissionProfilesRepository(orm).find(key);
      if (!stored) {
        throw new ApplicationError("NOT_FOUND", "No permission profile has this key.");
      }
      const label = input.label.trim();
      assertLabelAvailable(definitions, label);
      const kept = stored.added.filter(({ object }) => !Object.hasOwn(catalog, object));
      const added = [...kept, ...grantsToStore(input.grants, catalog)];
      const updatedAt = parseUpdatedAt(input.updatedAt);
      const saved = await transact(async (tx) => {
        const row = await permissionProfilesRepository(tx).save(key, updatedAt, {
          label,
          description: input.description ?? null,
          added,
        });
        if (!row) {
          throw new ApplicationError("CONFLICT", "The profile changed since you loaded it.");
        }
        return row;
      });
      logger.info(
        { profileKey: key, grantCount: saved.added.length },
        "Saved a custom permission profile",
      );
      return storedProfile(saved);
    },
  };
}

/** The profiles the advanced editor lists: code and module definitions with every stored version's time. */
async function readProfiles(orm: Orm, base: ProfileDefinitions): Promise<EditableProfile[]> {
  const rows = await permissionProfilesRepository(orm).list();
  const merged = mergeProfileDefinitions(base, rows);
  const stored = new Map(rows.map((row) => [row.key, row]));
  return Object.entries(merged).flatMap(([key, definition]) => {
    if (!definition) return [];
    const row = stored.get(key);
    return [
      {
        key,
        label: definition.label ?? BUILT_IN_LABELS[key as BuiltInProfile] ?? key,
        description: definition.description ?? null,
        builtIn: definition.builtIn,
        active: row?.active ?? true,
        grants: [...definition.grants],
        updatedAt: row?.updatedAt.toISOString() ?? CODE_UPDATED_AT,
      },
    ];
  });
}

function storedProfile({
  key,
  label,
  description,
  added,
  updatedAt,
}: StoredPermissionProfile): EditableProfile {
  return {
    key,
    label,
    description,
    builtIn: false,
    active: true,
    grants: added,
    updatedAt: updatedAt.toISOString(),
  };
}

/** Refuses a label a built-in or module profile has, ignoring case; custom labels clash in the database. */
function assertLabelAvailable(base: ProfileDefinitions, label: string): void {
  if (label.length === 0) {
    throw invalidInput([{ field: "label", code: "required" }]);
  }
  const wanted = label.toLowerCase();
  const taken = Object.entries(base).some(([key, definition]) => {
    if (!definition) return false;
    const defined = definition.label ?? BUILT_IN_LABELS[key as BuiltInProfile] ?? key;
    return defined.toLowerCase() === wanted;
  });
  if (taken) {
    throw invalidInput([{ field: "label", code: "taken" }]);
  }
}

function parseUpdatedAt(value: string): Date {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) {
    throw invalidInput([{ field: "updatedAt", code: "invalid" }]);
  }
  return date;
}

/** Every object Admin grants, with its actions; `act_as` is offered only on employees. */
function permissionCatalog(definitions: ProfileDefinitions): PermissionCatalog {
  const catalog = new Map<string, { actions: RecordAction[] }>();
  for (const grant of definitions.ADMIN.grants) {
    const entry = catalog.get(grant.object) ?? { actions: [] };
    for (const action of grant.actions) {
      if (action === "act_as" && grant.object !== "employee") continue;
      if (!entry.actions.includes(action)) entry.actions.push(action);
    }
    catalog.set(grant.object, entry);
  }
  return Object.fromEntries(catalog);
}

/** The validated draft grants as stored ones, each with its generated key. */
function grantsToStore(input: unknown, catalog: PermissionCatalog): StoredGrant[] {
  return parseCustomGrants(input, catalog).map((grant) => ({
    ...grant,
    key: `custom.${randomUUID()}`,
  }));
}
