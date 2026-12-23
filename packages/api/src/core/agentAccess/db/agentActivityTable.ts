import {
  bigint,
  boolean,
  index,
  integer,
  pgTable,
  text,
  timestamp,
  uuid,
} from "drizzle-orm/pg-core";

import { user } from "../../auth";
import { AGENT_ACTIVITY_OUTCOMES } from "../domain";
import { agentTokens } from "./agentTokensTable";

/**
 * One row per tool call of a person's agent: which tool, how it ended and whether it only read,
 * never what it read or was asked. Kept 30 days, and after the connection ends.
 */
export const agentActivity = pgTable(
  "agent_activity",
  {
    id: bigint("id", { mode: "bigint" }).primaryKey().generatedAlwaysAsIdentity(),
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    /** The client's name stays in the OAuth provider's client row. */
    clientId: text("client_id").notNull(),
    /** The OAuth consent in use when the call began. Token calls and older rows have none. */
    connectionId: text("connection_id"),
    tool: text("tool").notNull(),
    outcome: text("outcome", { enum: AGENT_ACTIVITY_OUTCOMES }).notNull(),
    /** Whether an answered call only read; false for changes, refused or failed calls. */
    readOnly: boolean("read_only").notNull().default(false),
    resultCount: integer("result_count"),
    /** The token the call used; null for an OAuth connection. */
    agentTokenId: uuid("agent_token_id").references(() => agentTokens.id, { onDelete: "cascade" }),
    calledAt: timestamp("called_at", { withTimezone: true }).notNull(),
  },
  // Serves a person's newest-first activity, which is also the keyset of its cursor.
  (table) => [
    index("agent_activity_user_id_id_idx").on(table.userId, table.id),
    index("agent_activity_connection_id_called_at_idx").on(table.connectionId, table.calledAt),
  ],
);
