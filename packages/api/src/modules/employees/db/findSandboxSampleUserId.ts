import { and, eq, ne, notExists, or, sql } from "drizzle-orm";
import { ormOf, type Tx } from "@getbroccoli/sdk/db";

import { account, user } from "../../../core/auth";
import type { SamplePerson } from "../../../core/sandboxes";
import { employees } from "./employeesTable";

/**
 * The one linked sample user (demo person or copied person) with the exact account name, or why the
 * name reaches none: nobody holds it, or more than one person does.
 */
export async function findSandboxSampleUserId(
  tx: Tx,
  name: string,
  ownerUserId: string | null,
): Promise<SamplePerson> {
  if (ownerUserId === null) return { reason: "UNKNOWN_PERSON" };
  const orm = ormOf(tx);
  const accounts = orm.select({ id: account.id }).from(account).where(eq(account.userId, user.id));
  const matches = await orm
    .select({ id: user.id })
    .from(employees)
    .innerJoin(user, eq(employees.userId, user.id))
    .where(
      and(
        // A copy of live data holds real people (not demo); the scrub removed their accounts.
        or(
          and(eq(employees.isDemo, true), eq(user.email, sql`${user.id} || '@sandbox.invalid'`)),
          eq(employees.isDemo, false),
        ),
        ne(user.id, ownerUserId),
        eq(sql`${user.name} collate "C"`, name),
        notExists(accounts),
      ),
    )
    .limit(2);
  if (matches.length === 1) return { id: matches[0]!.id };
  return { reason: matches.length === 0 ? "UNKNOWN_PERSON" : "AMBIGUOUS_PERSON" };
}
