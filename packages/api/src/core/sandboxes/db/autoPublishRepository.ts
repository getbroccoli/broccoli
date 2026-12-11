import { eq } from "drizzle-orm";
import { ormOf, type Orm, type Tx } from "@getbroccoli/sdk/db";

import { sandboxAutoPublish } from "./sandboxAutoPublishTable";

/** The agent connection a person's auto-publish switch is on for. */
export interface AutoPublishRepository {
  /** The connection the switch is on for, or null while it is off. */
  findConnectionId(userId: string): Promise<string | null>;
  /** Like `findConnectionId`, holding a share lock so a concurrent turn-off waits for the transaction. */
  lockConnectionId(userId: string): Promise<string | null>;
  /** Turns the switch on for this connection, replacing an earlier one. */
  turnOn(userId: string, connectionId: string, now: Date): Promise<void>;
  turnOff(userId: string): Promise<void>;
}

export function autoPublishRepository(db: Orm | Tx): AutoPublishRepository {
  const orm = ormOf(db);
  return {
    async findConnectionId(userId) {
      const [row] = await orm
        .select({ id: sandboxAutoPublish.agentConnectionId })
        .from(sandboxAutoPublish)
        .where(eq(sandboxAutoPublish.userId, userId));
      return row?.id ?? null;
    },
    async lockConnectionId(userId) {
      const [row] = await orm
        .select({ id: sandboxAutoPublish.agentConnectionId })
        .from(sandboxAutoPublish)
        .where(eq(sandboxAutoPublish.userId, userId))
        .for("share");
      return row?.id ?? null;
    },
    async turnOn(userId, connectionId, now) {
      await orm
        .insert(sandboxAutoPublish)
        .values({ userId, agentConnectionId: connectionId, turnedOnAt: now })
        .onConflictDoUpdate({
          target: sandboxAutoPublish.userId,
          set: { agentConnectionId: connectionId, turnedOnAt: now },
        });
    },
    async turnOff(userId) {
      await orm.delete(sandboxAutoPublish).where(eq(sandboxAutoPublish.userId, userId));
    },
  };
}
