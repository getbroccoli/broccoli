import { and, eq, or } from "drizzle-orm";
import { type Orm, ormOf, type Tx } from "@getbroccoli/sdk/db";

import { account, MANAGED_PROVIDER_ID, passwordAccountCondition, user } from "../../auth";

/** The sign-in email of `userId` when the user has a password or managed sign-in account, else null. */
export async function readPasswordUserEmail(db: Orm | Tx, userId: string): Promise<string | null> {
  const [row] = await ormOf(db)
    .select({ email: user.email })
    .from(user)
    .innerJoin(
      account,
      and(
        eq(account.userId, user.id),
        or(passwordAccountCondition(account), eq(account.providerId, MANAGED_PROVIDER_ID)),
      ),
    )
    .where(eq(user.id, userId))
    .limit(1);
  return row?.email ?? null;
}

/** The sign-in email of `userId`, with or without a password account. */
export async function readUserEmail(db: Orm | Tx, userId: string): Promise<string | null> {
  const [row] = await ormOf(db).select({ email: user.email }).from(user).where(eq(user.id, userId));
  return row?.email ?? null;
}
