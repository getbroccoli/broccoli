import type { Tx } from "@getbroccoli/sdk/db";
import type { SecurityContext } from "@getbroccoli/sdk/security";
import type { Employee } from "@getbroccoli/sdk/employees";
import type { HistoryAppend } from "@getbroccoli/sdk/records";

import { createRecordHistoryService } from "../../../core/records";
import { employmentRepository, locationRepository } from "../db";
import { employeeChanges, locationChanges, managerChanges } from "../domain";

const recordHistory = createRecordHistoryService();

/** Records the new employees with their location and manager by id, and publishes their addition, joining `tx`. */
export async function recordCreatedEmployees(
  ctx: SecurityContext,
  tx: Tx,
  employees: readonly Employee[],
  cause: HistoryAppend["cause"],
  managers: ReadonlyMap<string, Employee> = new Map(),
): Promise<void> {
  const startDates = await employmentRepository(tx).findStartDates(employees.map(({ id }) => id));
  const locationIds = [...new Set(employees.flatMap(({ locationId }) => locationId ?? []))];
  const locations = new Map(
    (locationIds.length === 0 ? [] : await locationRepository(tx).findByIds(locationIds)).map(
      (location) => [location.id, location],
    ),
  );
  await recordHistory.append(ctx, tx, {
    recordType: "employee",
    operation: "CREATED",
    cause,
    records: employees.map((employee) => ({
      recordId: employee.id,
      changes: [
        ...employeeChanges(null, { ...employee, startDate: startDates.get(employee.id) ?? null }),
        ...locationChanges(null, locations.get(employee.locationId ?? "") ?? null),
        ...managerChanges(null, managers.get(employee.id) ?? null),
      ],
    })),
  });
  if (employees.length > 0) {
    tx.publish("employees.added", { employeeIds: employees.map(({ id }) => id) });
  }
}
