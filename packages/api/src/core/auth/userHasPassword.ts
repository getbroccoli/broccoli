import { and, eq, isNotNull } from "drizzle-orm";
import { type Orm, ormOf, type Tx } from "@getbroccoli/sdk/db";

import { CREDENTIAL_PROVIDER_ID } from "./accountProviders";
import { account } from "./schema";

/** Whether `userId` has a credential account with a password. */
export async function readUserHasPassword(db: Orm | Tx, userId: string): Promise<boolean> {
  const [row] = await ormOf(db)
    .select({ id: account.id })
    .from(account)
    .where(
      and(
        eq(account.userId, userId),
        eq(account.providerId, CREDENTIAL_PROVIDER_ID),
        isNotNull(account.password),
      ),
    )
    .limit(1);
  return row !== undefined;
}
