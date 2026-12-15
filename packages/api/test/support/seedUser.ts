import { randomUUID } from "node:crypto";

import { hashPassword } from "better-auth/crypto";
import type { Orm } from "@getbroccoli/sdk/db";

import { account, MANAGED_PROVIDER_ID, user } from "../../src/core/auth";
import { userPermissionProfiles } from "../../src/core/security";

export async function seedUser(
  orm: Orm,
  {
    id = randomUUID(),
    email,
    password,
    managedAccount = false,
    name = "User",
    permissionProfiles = [],
  }: {
    id?: string;
    email: string;
    password?: string | null;
    managedAccount?: boolean;
    name?: string;
    permissionProfiles?: string[];
  },
): Promise<{ id: string; email: string }> {
  const saved = { id, email: email.toLowerCase() };
  await orm.insert(user).values({ ...saved, name });
  if (permissionProfiles.length > 0) {
    await orm
      .insert(userPermissionProfiles)
      .values(permissionProfiles.map((profile) => ({ userId: saved.id, profile })));
  }
  if (password !== undefined) {
    await orm.insert(account).values({
      id: randomUUID(),
      accountId: saved.id,
      providerId: "credential",
      userId: saved.id,
      password: password === null ? null : await hashPassword(password),
    });
  }
  if (managedAccount) {
    await orm.insert(account).values({
      id: randomUUID(),
      accountId: randomUUID(),
      providerId: MANAGED_PROVIDER_ID,
      userId: saved.id,
    });
  }
  return saved;
}
