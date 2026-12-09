import { todayInUtc } from "@getbroccoli/sdk/dates";
import type { Orm, Tx } from "@getbroccoli/sdk/db";
import type { EmployeeDirectory } from "@getbroccoli/sdk/security";

import { createOwnerService } from "../../../core/instance";
import { employeeRepository, employmentRepository } from "../db";

const owners = createOwnerService();

/** What permission checks read about people: who a user is, and who is above whom today; in `db`. */
export function employeeDirectory(db: Orm | Tx): EmployeeDirectory {
  const employees = employeeRepository(db);
  const employments = employmentRepository(db);
  const employeeIdOfUser = async (userId: string) =>
    (await employees.findByUserId(userId))?.id ?? null;
  return {
    employeeIdOfUser,
    // One query, so the whole line is read as it was at one moment.
    managersAbove: (employeeIds) => employments.findManagersAbove(employeeIds, todayInUtc()),
    reportsBelow: (employeeId) => employments.findReportsBelow(employeeId, todayInUtc()),
    ownersEmployeeId: async () => {
      const owner = await owners.readOwner(db);
      return owner ? employeeIdOfUser(owner.userId) : null;
    },
    usersOfEmployees: async (employeeIds) =>
      new Map((await employees.findByIds(employeeIds)).map(({ id, userId }) => [id, userId])),
  };
}
