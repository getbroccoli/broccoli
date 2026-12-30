import type { ModuleDependencies } from "@getbroccoli/sdk/module";
import type { ProfileDefinitions } from "@getbroccoli/sdk/security";

import { resolveUserSecurity } from "../../../core/instance";
import type { NotificationPeoplePort } from "../../../core/notifications";
import type { ReadEmployeeNames } from "../../../core/tasks";
import { employeeDirectory } from "../app";
import { employeeRepository } from "../db";

/** Notifications read whom they email through this: a joined employee's work email and their own context. */
export function createNotificationPeopleAdapter({
  orm,
  profiles,
}: Pick<ModuleDependencies, "orm"> & { profiles: ProfileDefinitions }): NotificationPeoplePort & {
  readEmployeeNames: ReadEmployeeNames;
} {
  const employees = employeeRepository(orm);
  return {
    async readRecipient(employeeId) {
      const employee = await employees.findById(employeeId);
      return employee && { email: employee.userId && employee.email };
    },
    async readRecipientSecurity(employeeId) {
      const employee = await employees.findById(employeeId);
      if (!employee?.userId || !employee.email) return null;
      return resolveUserSecurity(
        orm,
        { directory: employeeDirectory(orm), profiles },
        { id: employee.userId, email: employee.email },
      );
    },
    async readEmployeeNames(ids) {
      const found = ids.length ? await employees.findByIds(ids) : [];
      return new Map(found.map(({ id, firstName, lastName }) => [id, `${firstName} ${lastName}`]));
    },
  };
}
