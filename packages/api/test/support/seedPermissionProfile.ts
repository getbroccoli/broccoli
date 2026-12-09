import { randomUUID } from "node:crypto";

import type { Orm } from "@getbroccoli/sdk/db";

import { permissionProfiles, type StoredGrant } from "../../src/core/security";

export type ProfileOptions = {
  label?: string;
  description?: string | null;
  grants?: Omit<StoredGrant, "key">[];
  /** Stored as `operations_added`, the operations a custom profile holds. */
  operations?: string[];
  active?: boolean;
};

export type BuiltInProfileOptions = {
  key: "EMPLOYEE" | "ADMIN";
  active?: boolean;
  removed?: string[];
  added?: StoredGrant[];
  operationsAdded?: string[];
  operationsRemoved?: string[];
};

export async function seedPermissionProfile(
  orm: Orm,
  {
    label = "HR",
    description = null,
    grants = [],
    operations = [],
    active = true,
  }: ProfileOptions = {},
): Promise<{ key: string; updatedAt: string }> {
  const key = `custom.${randomUUID()}`;
  const now = new Date();
  await orm.insert(permissionProfiles).values({
    key,
    builtIn: false,
    active,
    label,
    description,
    added: grants.map((grant) => ({ ...grant, key: `custom.${randomUUID()}` })),
    operationsAdded: operations,
    createdAt: now,
    updatedAt: now,
  });
  return { key, updatedAt: now.toISOString() };
}

/** A stored row of a built-in profile, as a save or deactivation leaves it. */
export async function seedBuiltInProfile(
  orm: Orm,
  {
    key,
    active = true,
    removed = [],
    added = [],
    operationsAdded = [],
    operationsRemoved = [],
  }: BuiltInProfileOptions,
): Promise<void> {
  const now = new Date();
  await orm.insert(permissionProfiles).values({
    key,
    builtIn: true,
    active,
    label: key === "EMPLOYEE" ? "Employee" : "Admin",
    description: null,
    removed,
    added,
    operationsAdded,
    operationsRemoved,
    createdAt: now,
    updatedAt: now,
  });
}
