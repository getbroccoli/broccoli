import { sql } from "drizzle-orm";
import { pgEnum, pgTable, text, timestamp, uniqueIndex, uuid } from "drizzle-orm/pg-core";

import { user } from "../../auth";
import { AGENT_TOKEN_ACCESS, AGENT_TOKEN_PERMISSIONS } from "../domain";

export const agentTokenAccess = pgEnum("agent_token_access", AGENT_TOKEN_ACCESS);
export const agentTokenPermission = pgEnum("agent_token_permission", AGENT_TOKEN_PERMISSIONS);

/**
 * One scoped credential a person gave an unattended agent. Revoked rows stay, so activity keeps
 * the token's name; only the secret's hash is stored.
 */
export const agentTokens = pgTable(
  "agent_tokens",
  {
    id: uuid("id")
      .primaryKey()
      .default(sql`uuidv7()`),
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    name: text("name").notNull(),
    secretHash: text("secret_hash").notNull().unique("agent_tokens_secret_hash_unique"),
    modules: text("modules").array().notNull(),
    access: agentTokenAccess("access").notNull(),
    permissions: agentTokenPermission("permissions").array().notNull().default([]),
    expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
    lastUsedAt: timestamp("last_used_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    revokedAt: timestamp("revoked_at", { withTimezone: true }),
  },
  (table) => [
    // "Factory" and "factory" are one name, so activity says "via Factory" unambiguously.
    uniqueIndex(AGENT_TOKEN_LIVE_NAME_UNIQUE)
      .on(table.userId, sql`lower(${table.name})`)
      .where(sql`${table.revokedAt} is null`),
  ],
);

export const AGENT_TOKEN_LIVE_NAME_UNIQUE = "agent_tokens_live_name_unique";
