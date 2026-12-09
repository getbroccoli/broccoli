import { eq } from "drizzle-orm";
import { type Orm, ormOf, type Tx } from "@getbroccoli/sdk/db";

import { session } from "./schema";

interface BrowserSession {
  userId: string;
  expiresAt: Date;
  actingAsEmployeeId: string | null;
}

export interface BrowserSessionRepository {
  find(id: string): Promise<BrowserSession | null>;
  /** Deletes exactly one session in the caller's transaction, or returns null if already retired. */
  retire(token: string): Promise<BrowserSession | null>;
}

export function browserSessionRepository(db: Orm | Tx): BrowserSessionRepository {
  const fields = {
    userId: session.userId,
    expiresAt: session.expiresAt,
    actingAsEmployeeId: session.actingAsEmployeeId,
  };
  return {
    async find(id) {
      const [found] = await ormOf(db).select(fields).from(session).where(eq(session.id, id));
      return found ?? null;
    },
    async retire(token) {
      const [retired] = await ormOf(db)
        .delete(session)
        .where(eq(session.token, token))
        .returning(fields);
      return retired ?? null;
    },
  };
}
