import { randomUUID } from "node:crypto";

import { ApplicationError, invalidInput } from "@getbroccoli/sdk";
import type { Connection } from "@getbroccoli/sdk/db";
import type { ModuleDependencies } from "@getbroccoli/sdk/module";
import type { HistoryLine, RecordTypeRegistry } from "@getbroccoli/sdk/records";
import type { ProfileDefinitions, SecurityContext } from "@getbroccoli/sdk/security";

import type { CustomFields } from "../../../core/customFields";
import { createRecordHistoryReaderService } from "../../../core/records";
import {
  catalogOperations,
  customProfileKey,
  type DeclaredOperation,
  parseCustomGrants,
  permissionCatalog,
  permissionProfileRepository,
  permissionProfilesRepository,
  type StoredGrant,
} from "../../../core/security";
import { assertProfileLabelAvailable, nextCopyLabel, parseOperations } from "../domain";
import {
  grantsToStore,
  operationCatalog,
  permissionObjects,
  profileGrantCatalog,
  type OperationCatalogEntry,
  type PermissionObjectCatalogEntry,
} from "./profileGrants";
import { failureCode, logProfileChange } from "./profileLog";
import { profileChanges, storedProfile } from "./profileMapping";
import { appendProfileChange } from "./permissionProfileHistory";
import { permissionProfileRecordType } from "./permissionProfileRecordType";
import { parseUpdatedAt, profileConflict } from "./profileVersion";
import { readCustomProfile } from "./readCustomProfile";
import { listProfiles, readProfiles } from "./readProfiles";
import { saveBuiltInProfile } from "./saveBuiltInProfile";
import { storedCustomProfileChanges } from "./storedCustomProfileChanges";
import { switchProfileActive } from "./switchProfileActive";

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
  /** What code gives the built-in profile, before its stored changes; empty for a custom profile. */
  codeGrants: StoredGrant[];
  /** Every operation the profile gives, including a stored one no module offers any more. */
  operations: string[];
  /** What code gives the built-in profile, before its stored changes; empty for a custom profile. */
  codeOperations: string[];
  /** How many people hold it now. */
  peopleCount: number;
  /** The version a save carries back, so a save after another changes the profile is refused. */
  updatedAt: string;
}

/** Creating and changing the workspace's permission profiles. */
export interface PermissionProfileService {
  /** Needs MANAGE_PERMISSIONS and the caller's own identity. Built-in profiles first, then module profiles, then custom ones by label, each with its people count. */
  readProfiles(ctx: SecurityContext): Promise<EditableProfile[]>;
  /** What the grid offers: every permission object with the actions it supports and the fields it lists. Needs MANAGE_PERMISSIONS and the caller's own identity. */
  readObjects(ctx: SecurityContext): Promise<PermissionObjectCatalogEntry[]>;
  /** Every operation the editor may allow, in code Admin's order. Needs MANAGE_PERMISSIONS and the caller's own identity. */
  readOperations(ctx: SecurityContext): Promise<OperationCatalogEntry[]>;
  /** Needs MANAGE_PERMISSIONS and the caller's own identity. Creates an active custom profile with the grants and operations it offers. */
  createProfile(
    ctx: SecurityContext,
    input: { label: string; description?: string; grants?: unknown; operations?: unknown },
  ): Promise<EditableProfile>;
  /**
   * Needs MANAGE_PERMISSIONS and the caller's own identity. A custom profile replaces its label,
   * description and the grants the grid offers, keeping the stored grants it cannot show (an object
   * it no longer offers, Add outside Everyone); a built-in keeps code's label and description and
   * stores only its grant and operation changes. Without `grants` or `operations`, keeps every
   * stored one.
   */
  saveProfile(
    ctx: SecurityContext,
    input: {
      key: string;
      updatedAt: string;
      label: string;
      description?: string;
      grants?: unknown;
      operations?: unknown;
    },
  ): Promise<EditableProfile>;
  /**
   * Needs MANAGE_PERMISSIONS and the caller's own identity. Switches Admin or a custom profile on
   * or off when it still has the version the caller loaded; refuses a stale switch with CONFLICT.
   * Employee, Owner and module profiles stay on.
   */
  setProfileActive(
    ctx: SecurityContext,
    input: { key: string; active: boolean; updatedAt: string },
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
  declaredOperations = [],
  customFields,
  recordTypes,
}: Pick<ModuleDependencies, "orm" | "transact" | "logger"> & {
  /** The built-in and module profiles, which stored custom profiles join at read time. */
  profiles: ProfileDefinitions;
  /** The operations the build's modules declare, with their labels for the editor's catalog; none when a caller needs only grants. */
  declaredOperations?: readonly DeclaredOperation[];
  /** The active custom fields, for the labels of the editor's catalog. */
  customFields: CustomFields;
  /** Every record type the build registers, so the catalog reads fields made sensitive later. */
  recordTypes: () => RecordTypeRegistry;
}): PermissionProfileService {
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
      const types = recordTypes();
      return permissionObjects(permissionCatalog(definitions, types), types, customFields);
    },

    // eslint-disable-next-line @typescript-eslint/require-await -- refusals reject, as callers await them.
    async readOperations(ctx) {
      ctx.require("MANAGE_PERMISSIONS");
      ctx.requireOwnIdentity();
      return operationCatalog(definitions, declaredOperations);
    },

    async createProfile(ctx, input) {
      ctx.require("MANAGE_PERMISSIONS");
      ctx.requireOwnIdentity();
      const key = customProfileKey(randomUUID());
      const profile = await logProfileChange(logger, "create", key, async () => {
        const label = input.label.trim();
        assertProfileLabelAvailable(definitions, label);
        const grantCatalog = profileGrantCatalog(definitions, recordTypes(), customFields);
        const added =
          input.grants === undefined
            ? []
            : grantsToStore(parseCustomGrants(input.grants, grantCatalog));
        const operationsAdded =
          input.operations === undefined
            ? []
            : parseOperations(input.operations, catalogOperations(definitions));
        return transact(async (tx) => {
          const row = await permissionProfilesRepository(tx).insert({
            key,
            label,
            description: input.description ?? null,
            added,
            operationsAdded,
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
      return logProfileChange(logger, "save", key, async () => {
        if (key === "EMPLOYEE" || key === "ADMIN") {
          return saveBuiltInProfile(
            ctx,
            {
              transact,
              definitions,
              catalog: profileGrantCatalog(definitions, recordTypes(), customFields),
            },
            key,
            input,
          );
        }
        if (Object.hasOwn(definitions, key)) {
          throw invalidInput([{ field: "key", code: "not_allowed" }]);
        }
        const stored = await readCustomProfile(definitions, key, () => repository.find(key));
        const label = input.label.trim();
        assertProfileLabelAvailable(definitions, label);
        const grantCatalog = profileGrantCatalog(definitions, recordTypes(), customFields);
        const changes = {
          label,
          ...storedCustomProfileChanges(
            stored,
            input,
            grantCatalog,
            catalogOperations(definitions),
          ),
        };
        const updatedAt = parseUpdatedAt(input.updatedAt);
        const saved = await transact(async (tx) => {
          const row = await permissionProfilesRepository(tx).save(key, updatedAt, changes);
          if (!row) {
            throw profileConflict();
          }
          await appendProfileChange(ctx, tx, {
            operation: "UPDATED",
            profileKey: key,
            changes: profileChanges(stored, changes),
          });
          const counts = await permissionProfileRepository(tx).countProfiles();
          return { row, peopleCount: counts.get(key) ?? 0 };
        });
        return storedProfile(saved.row, saved.peopleCount);
      });
    },

    async setProfileActive(ctx, { key, active, updatedAt }) {
      ctx.require("MANAGE_PERMISSIONS");
      ctx.requireOwnIdentity();
      return logProfileChange(logger, "setActive", key, () =>
        switchProfileActive(ctx, { transact, definitions }, key, active, updatedAt),
      );
    },

    async duplicateProfile(ctx, { key }) {
      ctx.require("MANAGE_PERMISSIONS");
      ctx.requireOwnIdentity();
      const copyKey = customProfileKey(randomUUID());
      try {
        for (let attempt = 0; ; attempt += 1) {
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
                // Bank details are granted only by code; a custom copy the editor cannot show must not hold them.
                added: grantsToStore(
                  source.grants.filter(({ object }) => object !== "bank_account"),
                ),
                operationsAdded: [],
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
            // Another copy took the label first: the next one gets the following number. Once the
            // attempts run out the claim kept moving, which is a conflict, not a bad label.
            if (!isLabelTaken(error)) throw error;
            if (attempt + 1 < MAX_DUPLICATE_ATTEMPTS) continue;
            throw new ApplicationError("CONFLICT", COPY_NAME_RACE_REFUSAL);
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
        await transact(async (tx) => {
          const profile = await readCustomProfile(definitions, key, () =>
            permissionProfilesRepository(tx).lock(key),
          );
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

/** Whether a write lost a race for a label another profile just took. */
function isLabelTaken(error: unknown): boolean {
  return (
    error instanceof ApplicationError &&
    error.code === "INVALID_INPUT" &&
    error.fieldErrors.some(({ field, code }) => field === "label" && code === "taken")
  );
}

/** How many copy names a duplicate tries before refusing: the database's case rule can keep one taken. */
const MAX_DUPLICATE_ATTEMPTS = 3;

/** The refusal when competing copies kept claiming each next name, so the caller has none left to blame. */
const COPY_NAME_RACE_REFUSAL = "Another copy was just made; try again.";

/** The reason a profile cannot go until nobody holds it, with the exact people it names. */
function heldProfileRefusal(peopleCount: number): string {
  return `Remove it from ${peopleCount} ${peopleCount === 1 ? "person" : "people"} first`;
}
