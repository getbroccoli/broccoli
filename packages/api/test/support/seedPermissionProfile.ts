import { randomUUID } from "node:crypto";

import type { Orm } from "@broccoli/sdk/db";
import type { Grant } from "@broccoli/sdk/security";

import { permissionProfiles } from "../../src/core/security";

export async function seedPermissionProfile(
  orm: Orm,
  {
    label = "HR",
    description = null,
    grants = [],
  }: {
    label?: string;
    description?: string | null;
    grants?: Omit<Grant, "key">[];
  } = {},
): Promise<{ key: string }> {
  const key = `custom.${randomUUID()}`;
  const now = new Date();
  await orm.insert(permissionProfiles).values({
    key,
    builtIn: false,
    active: true,
    label,
    description,
    added: grants.map((grant) => ({ ...grant, key: `custom.${randomUUID()}` })),
    createdAt: now,
    updatedAt: now,
  });
  return { key };
}
