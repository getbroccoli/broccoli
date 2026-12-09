import { randomUUID } from "node:crypto";

import type { Orm } from "@broccoli/sdk/db";

import { permissionProfiles, type StoredGrant } from "../../src/core/security";

export type ProfileOptions = {
  label?: string;
  description?: string | null;
  grants?: Omit<StoredGrant, "key">[];
  active?: boolean;
};

export type BuiltInProfileOptions = {
  key: "EMPLOYEE" | "ADMIN";
  active?: boolean;
  removed?: string[];
  added?: StoredGrant[];
};

export async function seedPermissionProfile(
  orm: Orm,
  { label = "HR", description = null, grants = [], active = true }: ProfileOptions = {},
): Promise<{ key: string }> {
  const key = `custom.${randomUUID()}`;
  const now = new Date();
  await orm.insert(permissionProfiles).values({
    key,
    builtIn: false,
    active,
    label,
    description,
    added: grants.map((grant) => ({ ...grant, key: `custom.${randomUUID()}` })),
    createdAt: now,
    updatedAt: now,
  });
  return { key };
}

/** A stored row of a built-in profile, as a save or deactivation leaves it. */
export async function seedBuiltInProfile(
  orm: Orm,
  { key, active = true, removed = [], added = [] }: BuiltInProfileOptions,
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
    createdAt: now,
    updatedAt: now,
  });
}
