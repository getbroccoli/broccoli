import type { Employees } from "@getbroccoli/sdk/employees";
import type { ModuleDependencies } from "@getbroccoli/sdk/module";

import { employeeRepository, employmentRepository, termsRepository } from "../db";
import { createEmployeeReadService } from "./employeeReadService";
import { createEmployeeSetupService } from "./employeeSetupService";
import { readMemberships } from "./employmentTerms/membershipsAfterMove";
import { readWorkingWeeksIn } from "./employmentTerms/employeeWorkingPatternService";
import { readableLocations } from "./locationRecordType";

/** The employees handle other modules get: checked reads apply the caller's scope, trusted ones join `tx`. */
export function createEmployeesHandle({ orm }: Pick<ModuleDependencies, "orm">): Employees {
  const reads = createEmployeeReadService({ orm });
  return {
    read: reads.readEmployees,
    list: (ctx, { search, ...page }) => reads.listEmployees(ctx, { ...page, filter: { search } }),
    readLocations: async (ctx, locationIds) =>
      new Map(
        (await readableLocations(orm, ctx, locationIds)).map((location) => [location.id, location]),
      ),
    readLeavingDates: reads.readLeavingDates,
    setUpTerms: createEmployeeSetupService().setUpTerms,
    trusted: (tx) => ({
      async read(employeeIds) {
        const found = await employeeRepository(tx).findByIds(employeeIds);
        return new Map(found.map((employee) => [employee.id, employee]));
      },
      readEmploymentPeriods: (employeeIds) => employmentRepository(tx).findPeriods(employeeIds),
      readTermsMemberships: (employeeIds, move) => readMemberships(tx, employeeIds, move),
      async readTermsMemberIds(termsIds) {
        const repository = termsRepository(tx);
        const existing = await repository.findNames(termsIds);
        const members = await repository.findMemberIds([...existing.keys()]);
        return new Map([...existing.keys()].map((id) => [id, members.get(id) ?? []]));
      },
      readWorkingWeeks: (input) => readWorkingWeeksIn(tx, input),
      lock: (employeeIds) => employeeRepository(tx).lockByIds(employeeIds),
      holdWrites: () => employmentRepository(tx).lockForReads(),
    }),
  };
}
