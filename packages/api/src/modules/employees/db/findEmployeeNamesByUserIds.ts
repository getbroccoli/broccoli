import { inArray } from "drizzle-orm";
import type { Orm } from "@getbroccoli/sdk/db";

import { employees } from "./employeesTable";

/**
 * The full name of each user's linked employee, by user id; users without one are left out. Names
 * alone, so the caller can say who did something beyond what it may read of their record.
 */
export async function findEmployeeNamesByUserIds(
  orm: Orm,
  userIds: readonly string[],
): Promise<Map<string, string>> {
  if (userIds.length === 0) return new Map();
  const rows = await orm
    .select({
      userId: employees.userId,
      firstName: employees.firstName,
      lastName: employees.lastName,
    })
    .from(employees)
    .where(inArray(employees.userId, [...userIds]));
  return new Map(
    rows.flatMap(({ userId, firstName, lastName }) =>
      userId === null ? [] : [[userId, `${firstName} ${lastName}`] as const],
    ),
  );
}
