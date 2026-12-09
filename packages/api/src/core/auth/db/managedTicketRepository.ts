import { eq, lt } from "drizzle-orm";
import { isUniqueViolation, type Orm, ormOf, type Tx } from "@getbroccoli/sdk/db";

import { managedTicket } from "./managedTicketTable";

/** Used sign-in tickets, managed or sandbox, inside the transaction that signs their user in. */
export interface ManagedTicketRepository {
  /** False when the ticket was used before; a concurrent use waits for the other to end. */
  consume(jti: string, expiresAt: Date): Promise<boolean>;
  /** True once the ticket was used; a check before work, never instead of `consume`. */
  isConsumed(jti: string): Promise<boolean>;
  deleteExpired(now: Date): Promise<void>;
}

export function managedTicketRepository(tx: Orm | Tx): ManagedTicketRepository {
  const orm = () => ormOf(tx);

  return {
    consume: async (jti: string, expiresAt: Date): Promise<boolean> => {
      try {
        await orm().insert(managedTicket).values({ jti, expiresAt });
        return true;
      } catch (error) {
        if (isUniqueViolation(error, "managed_ticket_pkey")) {
          return false;
        }
        throw error;
      }
    },

    isConsumed: async (jti: string): Promise<boolean> => {
      const used = await orm()
        .select({ jti: managedTicket.jti })
        .from(managedTicket)
        .where(eq(managedTicket.jti, jti))
        .limit(1);
      return used.length > 0;
    },

    deleteExpired: async (now: Date): Promise<void> => {
      await orm().delete(managedTicket).where(lt(managedTicket.expiresAt, now));
    },
  };
}
