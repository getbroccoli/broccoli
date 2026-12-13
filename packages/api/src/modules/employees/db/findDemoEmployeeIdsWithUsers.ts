import { and, eq, inArray, isNotNull } from "drizzle-orm";
import { ormOf, type Tx } from "@getbroccoli/sdk/db";

import { employees } from "./employeesTable";

/** The demo employees among these ids who have a user, so a sandbox may give them profiles. */
export async function findDemoEmployeeIdsWithUsers(
  tx: Tx,
  ids: readonly string[],
): Promise<string[]> {
  if (ids.length === 0) return [];
  const rows = await ormOf(tx)
    .select({ id: employees.id })
    .from(employees)
    .where(
      and(inArray(employees.id, [...ids]), eq(employees.isDemo, true), isNotNull(employees.userId)),
    );
  return rows.map(({ id }) => id);
}
