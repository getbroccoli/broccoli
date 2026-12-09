import type { Orm } from "@getbroccoli/sdk/db";

import { agentTokens } from "../../src/core/agentAccess/db";
import {
  type AgentTokenAccess,
  hashAgentTokenSecret,
  newAgentTokenSecret,
} from "../../src/core/agentAccess/domain";
import { user } from "../../src/core/auth";

const DAY_MS = 24 * 60 * 60 * 1000;

/**
 * A person's agent token as create leaves it: only the secret's hash is stored, with the user row
 * added when the test's security context has none.
 */
export async function seedAgentToken(
  orm: Orm,
  {
    userId,
    name = "Factory",
    modules = ["acme.example"],
    access = "READ_AND_WRITE",
    expiresAt = new Date(Date.now() + 90 * DAY_MS),
    revokedAt = null,
  }: {
    userId: string;
    name?: string;
    modules?: string[];
    access?: AgentTokenAccess;
    expiresAt?: Date;
    revokedAt?: Date | null;
  },
): Promise<{ id: string; secret: string }> {
  const secret = newAgentTokenSecret();
  await orm
    .insert(user)
    .values({ id: userId, name: "User", email: `${userId}@example.com` })
    .onConflictDoNothing();
  const [token] = await orm
    .insert(agentTokens)
    .values({
      userId,
      name,
      secretHash: hashAgentTokenSecret(secret),
      modules,
      access,
      expiresAt,
      revokedAt,
    })
    .returning({ id: agentTokens.id });
  return { id: token!.id, secret };
}
