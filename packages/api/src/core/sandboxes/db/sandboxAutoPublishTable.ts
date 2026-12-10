import { pgTable, text, timestamp } from "drizzle-orm/pg-core";

/**
 * A person's switch for publishing what their agent marks ready, bound to the agent connection
 * that was current when they turned it on. Users are referenced without foreign keys, like
 * sandboxes do.
 */
export const sandboxAutoPublish = pgTable("sandbox_auto_publish", {
  userId: text("user_id").primaryKey(),
  agentConnectionId: text("agent_connection_id").notNull(),
  turnedOnAt: timestamp("turned_on_at", { withTimezone: true }).notNull(),
});
