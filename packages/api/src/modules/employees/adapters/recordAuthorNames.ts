import type { Orm } from "@getbroccoli/sdk/db";

import type { ReadEmployeeNamesByUser } from "../../../core/records";
import { employeeRepository } from "../db";

/** History names a change's author by the employee linked to their user, through this. */
export function createRecordAuthorNames({ orm }: { orm: Orm }): ReadEmployeeNamesByUser {
  const employees = employeeRepository(orm);
  return async (userIds) => {
    if (userIds.length === 0) return new Map();
    const found = await employees.findByUserIds(userIds);
    return new Map(
      found.flatMap(({ userId, firstName, lastName }) =>
        userId ? [[userId, `${firstName} ${lastName}`] as const] : [],
      ),
    );
  };
}
