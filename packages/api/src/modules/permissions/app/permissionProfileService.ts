import { randomUUID } from "node:crypto";

import { ApplicationError, invalidInput } from "@broccoli/sdk";
import type { Orm } from "@broccoli/sdk/db";
import type { ModuleDependencies } from "@broccoli/sdk/module";
import type { RecordType, RecordTypeRegistry } from "@broccoli/sdk/records";
import type {
  BuiltInProfile,
  Grant,
  ProfileDefinitions,
  RecordAction,
  SecurityContext,
} from "@broccoli/sdk/security";

import { permissionObjectOf } from "../../../core/records";
import {
  parseCustomGrants,
  permissionProfilesRepository,
  type PermissionCatalog,
  readProfileDefinitions,
  type StoredPermissionProfile,
} from "../../../core/security";
import { employeeRecordType, termsRecordType } from "../../employees";

/** A permission profile the advanced editor lists and changes. */
export interface EditableProfile {
  key: string;
  label: string;
  description: string | null;
  builtIn: boolean;
  active: boolean;
  grants: Grant[];
  /** The version a save carries back; a built-in profile kept as code never changes. */
  updatedAt: string;
}

/** Creating and changing the workspace's permission profiles. */
export interface PermissionProfileService {
  /** Needs MANAGE_PERMISSIONS. Built-in profiles first (EMPLOYEE, ADMIN, OWNER, as code), then module profiles, then custom ones by label. */
  readProfiles(ctx: SecurityContext): Promise<EditableProfile[]>;
  /** What the grid offers: every permission object with the actions it supports and its editable fields. Needs MANAGE_PERMISSIONS. */
  readObjects(
    ctx: SecurityContext,
  ): Promise<{ object: string; actions: RecordAction[]; editableFields: string[] }[]>;
  /** Needs MANAGE_PERMISSIONS. Creates an active custom profile with no grants. */
  createProfile(
    ctx: SecurityContext,
    input: { label: string; description?: string },
  ): Promise<EditableProfile>;
  /** Needs MANAGE_PERMISSIONS. Replaces a custom profile's label, description and grants in one transaction. */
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
  const catalog = permissionCatalog(orm, definitions);
  return {
    async readProfiles(ctx) {
      ctx.require("MANAGE_PERMISSIONS");
      return readProfiles(orm, definitions);
    },

    // eslint-disable-next-line @typescript-eslint/require-await -- refusals reject, as callers await them.
    async readObjects(ctx) {
      ctx.require("MANAGE_PERMISSIONS");
      return Object.entries(catalog).map(([object, { actions, editableFields }]) => ({
        object,
        actions: [...actions],
        editableFields: [...editableFields],
      }));
    },

    async createProfile(ctx, { label, description }) {
      ctx.require("MANAGE_PERMISSIONS");
      const trimmed = label.trim();
      await assertLabelAvailable(orm, definitions, trimmed);
      const key = `custom.${randomUUID()}`;
      const profile = await permissionProfilesRepository(orm).insert({
        key,
        label: trimmed,
        description: description ?? null,
        added: [],
      });
      logger.info({ profileKey: key }, "Created a custom permission profile");
      return storedProfile(profile);
    },

    async saveProfile(ctx, input) {
      ctx.require("MANAGE_PERMISSIONS");
      const { key } = input;
      if (Object.hasOwn(definitions, key)) {
        throw invalidInput([{ field: "key", code: "not_allowed" }]);
      }
      const stored = await permissionProfilesRepository(orm).find(key);
      if (!stored) {
        throw new ApplicationError("NOT_FOUND", "No permission profile has this key.");
      }
      const label = input.label.trim();
      await assertLabelAvailable(orm, definitions, label, key);
      const added = parseCustomGrants(input.grants, catalog).map((grant) => ({
        ...grant,
        key: `custom.${randomUUID()}`,
      }));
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
  const merged = await readProfileDefinitions(orm, base);
  const stored = new Map(
    (await permissionProfilesRepository(orm).list()).map((row) => [row.key, row]),
  );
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

/** Refuses a label another profile has, ignoring case; a profile's own label does not clash with itself. */
async function assertLabelAvailable(
  orm: Orm,
  base: ProfileDefinitions,
  label: string,
  ownKey?: string,
): Promise<void> {
  if (label.length === 0) {
    throw invalidInput([{ field: "label", code: "required" }]);
  }
  const labels = new Map<string, string>();
  for (const [key, definition] of Object.entries(base)) {
    if (!definition) continue;
    const label = definition.label ?? BUILT_IN_LABELS[key as BuiltInProfile] ?? key;
    labels.set(label.toLowerCase(), key);
  }
  for (const row of await permissionProfilesRepository(orm).list()) {
    labels.set(row.label.toLowerCase(), row.key);
  }
  const holder = labels.get(label.toLowerCase());
  if (holder !== undefined && holder !== ownKey) {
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

/** Every object Admin grants, with its actions and the editable fields its record type registers. */
function permissionCatalog(orm: Orm, definitions: ProfileDefinitions): PermissionCatalog {
  const registrations: RecordTypeRegistry = {
    employee: employeeRecordType(orm),
    terms: termsRecordType(orm),
  };
  const catalog = new Map<string, { actions: RecordAction[]; editableFields: string[] }>();
  for (const grant of definitions.ADMIN.grants) {
    const entry = catalog.get(grant.object) ?? {
      actions: [],
      editableFields: editableFieldsOf(registrations, grant.object),
    };
    for (const action of grant.actions) {
      if (!entry.actions.includes(action)) entry.actions.push(action);
    }
    catalog.set(grant.object, entry);
  }
  return Object.fromEntries(catalog);
}

function editableFieldsOf(registry: RecordTypeRegistry, object: string): string[] {
  for (const [recordType, registration] of Object.entries(registry)) {
    if (
      registration &&
      "permissions" in registration &&
      permissionObjectOf(recordType as RecordType, registration) === object
    ) {
      return [...registration.permissions.editableFields];
    }
  }
  return [];
}
