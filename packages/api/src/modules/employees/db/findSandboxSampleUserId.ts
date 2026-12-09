import { and, eq, ne, notExists, sql } from "drizzle-orm";
import { ormOf, type Tx } from "@getbroccoli/sdk/db";

import { account, user } from "../../../core/auth";
import { employees } from "./employeesTable";

/** Returns the one linked sample user with the exact account name, if there is one. */
export async function findSandboxSampleUserId(
  tx: Tx,
  name: string,
  ownerUserId: string,
): Promise<string | null> {
  const orm = ormOf(tx);
  const accounts = orm.select({ id: account.id }).from(account).where(eq(account.userId, user.id));
  const matches = await orm
    .select({ id: user.id })
    .from(employees)
    .innerJoin(user, eq(employees.userId, user.id))
    .where(
      and(
        eq(employees.isDemo, true),
        ne(user.id, ownerUserId),
        eq(sql`${user.name} collate "C"`, name),
        eq(user.email, sql`${user.id} || '@sandbox.invalid'`),
        notExists(accounts),
      ),
    )
    .limit(2);
  return matches.length === 1 ? matches[0]!.id : null;
}
