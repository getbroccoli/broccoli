import { randomUUID } from "node:crypto";

import { ApplicationError, invalidInput } from "@broccoli/sdk";
import type { Connection } from "@broccoli/sdk/db";
import type { ModuleDependencies } from "@broccoli/sdk/module";
import type { HistoryLine } from "@broccoli/sdk/records";
import type {
  Operation,
  ProfileDefinitions,
  RecordAction,
  SecurityContext,
} from "@broccoli/sdk/security";

import { createRecordHistoryReaderService } from "../../../core/records";
import {
  customProfileKey,
  parseCustomGrants,
  permissionProfileRepository,
  permissionProfilesRepository,
  type PermissionProfilesRepository,
  type StoredGrant,
} from "../../../core/security";
import { mergeGridGrants, nextCopyLabel } from "../domain";
import { assertProfileLabelAvailable } from "./assertProfileLabelAvailable";
import { grantsToStore, permissionCatalog } from "./profileGrants";
import { failureCode, logProfileChange } from "./profileLog";
import { profileChanges, storedProfile } from "./profileMapping";
import { appendProfileChange } from "./permissionProfileHistory";
import { permissionProfileRecordType } from "./permissionProfileRecordType";
import { listProfiles, readProfiles } from "./readProfiles";

/** A permission profile the advanced editor lists and changes. */
export interface EditableProfile {
  /** The record identity, the same as `key`. */
  id: string;
  key: string;
  label: string;
  description: string | null;
  builtIn: boolean;
  active: boolean;
  grants: StoredGrant[];
  /** What it does outside any record, such as resetting the workspace; only built-in profiles have any. */
  operations: Operation[];
  /** How many people hold it now. */
  peopleCount: number;
  /** The version a save carries back; a built-in profile kept as code never changes. */
  updatedAt: string;
}

/** Creating and changing the workspace's permission profiles. */
export interface PermissionProfileService {
  /** Needs MANAGE_PERMISSIONS and the caller's own identity. Built-in profiles first, then module and custom ones by label, each with its people count. */
  readProfiles(ctx: SecurityContext): Promise<EditableProfile[]>;
  /** What the grid offers: every permission object with the actions it supports. Needs MANAGE_PERMISSIONS and the caller's own identity. */
  readObjects(ctx: SecurityContext): Promise<{ object: string; actions: RecordAction[] }[]>;
  /** Needs MANAGE_PERMISSIONS and the caller's own identity. Creates an active custom profile with its grants. */
  createProfile(
    ctx: SecurityContext,
    input: { label: string; description?: string; grants?: unknown },
  ): Promise<EditableProfile>;
  /**
   * Needs MANAGE_PERMISSIONS and the caller's own identity. Replaces a custom profile's label,
   * description and the grants on objects the editor offers, and keeps its grants on objects it no
   * longer offers, in one transaction. Without `grants`, keeps every stored grant.
   */
  saveProfile(
    ctx: SecurityContext,
    input: {
      key: string;
      updatedAt: string;
      label: string;
      description?: string;
      grants?: unknown;
    },
  ): Promise<EditableProfile>;
  /** Needs MANAGE_PERMISSIONS and the caller's own identity. Copies any listed profile's record grants into a fresh custom one with no holders. */
  duplicateProfile(ctx: SecurityContext, input: { key: string }): Promise<EditableProfile>;
  /** Needs MANAGE_PERMISSIONS and the caller's own identity. Deletes an unused custom profile; refuses one somebody holds with CONFLICT. */
  deleteProfile(ctx: SecurityContext, input: { key: string }): Promise<{ key: string }>;
  /** Needs MANAGE_PERMISSIONS and the caller's own identity. The profile's own history, newest first, readable also after it is deleted. */
  readProfileHistory(
    ctx: SecurityContext,
    input: { key: string; first?: number; after?: string | null },
  ): Promise<Connection<HistoryLine>>;
}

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
  const repository = permissionProfilesRepository(orm);
  const history = createRecordHistoryReaderService(orm, {
    permission_profile: permissionProfileRecordType(orm),
  });
  return {
    async readProfiles(ctx) {
      ctx.require("MANAGE_PERMISSIONS");
      ctx.requireOwnIdentity();
      return readProfiles(ctx, orm, definitions);
    },

    // eslint-disable-next-line @typescript-eslint/require-await -- refusals reject, as callers await them.
    async readObjects(ctx) {
      ctx.require("MANAGE_PERMISSIONS");
      ctx.requireOwnIdentity();
      return Object.entries(catalog).map(([object, { actions }]) => ({
        object,
        actions: [...actions],
      }));
    },

    async createProfile(ctx, input) {
      ctx.require("MANAGE_PERMISSIONS");
      ctx.requireOwnIdentity();
      const key = customProfileKey(randomUUID());
      const profile = await logProfileChange(logger, "create", key, async () => {
        const label = input.label.trim();
        assertProfileLabelAvailable(definitions, label);
        const added =
          input.grants === undefined ? [] : grantsToStore(parseCustomGrants(input.grants, catalog));
        return transact(async (tx) => {
          const row = await permissionProfilesRepository(tx).insert({
            key,
            label,
            description: input.description ?? null,
            added,
          });
          await appendProfileChange(ctx, tx, {
            operation: "CREATED",
            profileKey: key,
            changes: [{ field: "label", oldValue: null, newValue: label }],
          });
          return row;
        });
      });
      return storedProfile(profile, 0);
    },

    async saveProfile(ctx, input) {
      ctx.require("MANAGE_PERMISSIONS");
      ctx.requireOwnIdentity();
      const { key } = input;
      const saved = await logProfileChange(logger, "save", key, async () => {
        const stored = await readCustomProfile(repository, definitions, key);
        const label = input.label.trim();
        assertProfileLabelAvailable(definitions, label);
        const description = input.description ?? null;
        const added =
          input.grants === undefined
            ? stored.added
            : [
                ...stored.added.filter(({ object }) => !Object.hasOwn(catalog, object)),
                ...grantsToStore(
                  mergeGridGrants(stored.added, parseCustomGrants(input.grants, catalog)),
                ),
              ];
        const changes = profileChanges(stored, { label, description, added });
        const updatedAt = parseUpdatedAt(input.updatedAt);
        return transact(async (tx) => {
          const row = await permissionProfilesRepository(tx).save(key, updatedAt, {
            label,
            description,
            added,
          });
          if (!row) {
            throw new ApplicationError(
              "CONFLICT",
              "Someone changed this profile; reload to see their changes",
            );
          }
          await appendProfileChange(ctx, tx, {
            operation: "UPDATED",
            profileKey: key,
            changes,
          });
          const counts = await permissionProfileRepository(tx).countProfiles();
          return { row, peopleCount: counts.get(key) ?? 0 };
        });
      });
      return storedProfile(saved.row, saved.peopleCount);
    },

    async duplicateProfile(ctx, { key }) {
      ctx.require("MANAGE_PERMISSIONS");
      ctx.requireOwnIdentity();
      const copyKey = customProfileKey(randomUUID());
      try {
        for (;;) {
          const profiles = await listProfiles(orm, definitions);
          const source = profiles.find((profile) => profile.key === key);
          if (!source) {
            throw new ApplicationError("NOT_FOUND", "No permission profile has this key.");
          }
          const taken = new Set(profiles.map(({ label }) => label.toLowerCase()));
          const label = nextCopyLabel(source.label, taken);
          try {
            const copy = await transact(async (tx) => {
              const row = await permissionProfilesRepository(tx).insert({
                key: copyKey,
                label,
                description: source.description,
                added: grantsToStore(source.grants),
              });
              await appendProfileChange(ctx, tx, {
                operation: "CREATED",
                profileKey: copyKey,
                changes: [{ field: "label", oldValue: null, newValue: label }],
              });
              return row;
            });
            logger.info(
              { operation: "duplicate", profileKey: copyKey, sourceProfileKey: key },
              "Duplicated a permission profile",
            );
            return storedProfile(copy, 0);
          } catch (error) {
            // Another copy took the label first: the next one gets the following number.
            if (isLabelTaken(error)) continue;
            throw error;
          }
        }
      } catch (error) {
        logger.warn(
          { operation: "duplicate", profileKey: key, failure: failureCode(error) },
          "Could not duplicate a permission profile",
        );
        throw error;
      }
    },

    async deleteProfile(ctx, { key }) {
      ctx.require("MANAGE_PERMISSIONS");
      ctx.requireOwnIdentity();
      await logProfileChange(logger, "delete", key, async () => {
        if (Object.hasOwn(definitions, key)) {
          throw invalidInput([{ field: "key", code: "not_allowed" }]);
        }
        await transact(async (tx) => {
          const profile = await permissionProfilesRepository(tx).lock(key);
          if (!profile) {
            throw new ApplicationError("NOT_FOUND", "No permission profile has this key.");
          }
          if (profile.builtIn) {
            throw invalidInput([{ field: "key", code: "not_allowed" }]);
          }
          const counts = await permissionProfileRepository(tx).countProfiles();
          const peopleCount = counts.get(key) ?? 0;
          if (peopleCount > 0) {
            throw new ApplicationError("CONFLICT", heldProfileRefusal(peopleCount));
          }
          await permissionProfilesRepository(tx).delete(key);
          await appendProfileChange(ctx, tx, {
            operation: "DELETED",
            profileKey: key,
            changes: [{ field: "label", oldValue: profile.label, newValue: null }],
          });
        });
      });
      return { key };
    },

    readProfileHistory: (ctx, { key, first, after }) =>
      history.readHistory(ctx, "permission_profile", key, { first, after }),
  };
}

/** The stored custom profile a save changes; refuses a code profile or an unknown key. */
async function readCustomProfile(
  repository: PermissionProfilesRepository,
  definitions: ProfileDefinitions,
  key: string,
) {
  if (Object.hasOwn(definitions, key)) {
    throw invalidInput([{ field: "key", code: "not_allowed" }]);
  }
  const stored = await repository.find(key);
  if (!stored) {
    throw new ApplicationError("NOT_FOUND", "No permission profile has this key.");
  }
  if (stored.builtIn) {
    throw invalidInput([{ field: "key", code: "not_allowed" }]);
  }
  return stored;
}

/** Whether a write lost a race for a label another profile just took. */
function isLabelTaken(error: unknown): boolean {
  return (
    error instanceof ApplicationError &&
    error.code === "INVALID_INPUT" &&
    error.fieldErrors.some(({ field, code }) => field === "label" && code === "taken")
  );
}

/** The reason a profile cannot go until nobody holds it, with the exact people it names. */
function heldProfileRefusal(peopleCount: number): string {
  return `Remove it from ${peopleCount} ${peopleCount === 1 ? "person" : "people"} first`;
}

function parseUpdatedAt(value: string): Date {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) {
    throw invalidInput([{ field: "updatedAt", code: "invalid" }]);
  }
  return date;
}
