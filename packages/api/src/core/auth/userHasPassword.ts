import { and, eq, isNotNull } from "drizzle-orm";
import { type Orm, ormOf, type Tx } from "@getbroccoli/sdk/db";

import { CREDENTIAL_PROVIDER_ID } from "./accountProviders";
import { account } from "./schema";

/** Matches an `account` row that holds a credential password. */
export function passwordAccountCondition(accountTable: typeof account) {
  return and(eq(accountTable.providerId, CREDENTIAL_PROVIDER_ID), isNotNull(accountTable.password));
}

/** Whether `userId` has a credential account with a password. */
export async function readUserHasPassword(db: Orm | Tx, userId: string): Promise<boolean> {
  const [row] = await ormOf(db)
    .select({ id: account.id })
    .from(account)
    .where(and(eq(account.userId, userId), passwordAccountCondition(account)))
    .limit(1);
  return row !== undefined;
}
