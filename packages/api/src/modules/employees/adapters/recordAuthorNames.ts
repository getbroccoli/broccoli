import type { Orm } from "@getbroccoli/sdk/db";

import type { ReadEmployeeNames, ReadEmployeesByUser } from "../../../core/records";
import { createEmployeeReadService } from "../app";
import { employeeRepository } from "../db";

/** History names a change's author by the employee linked to their user, through this. */
export function createRecordAuthorEmployees({ orm }: { orm: Orm }): ReadEmployeesByUser {
  const employees = employeeRepository(orm);
  return async (userIds) => {
    if (userIds.length === 0) return new Map();
    const found = await employees.findByUserIds(userIds);
    return new Map(
      found.flatMap(({ id, userId, firstName, lastName }) =>
        userId ? [[userId, { employeeId: id, name: `${firstName} ${lastName}` }] as const] : [],
      ),
    );
  };
}

/** A grouped list names its person groups by the full name of each employee the caller may read. */
export function createRecordPersonNames({ orm }: { orm: Orm }): ReadEmployeeNames {
  const employees = createEmployeeReadService({ orm });
  return async (ctx, employeeIds) => {
    if (employeeIds.length === 0) return new Map();
    const found = await employees.readEmployees(ctx, employeeIds);
    return new Map(
      [...found.values()].map(({ id, firstName, lastName }) => [id, `${firstName} ${lastName}`]),
    );
  };
}
