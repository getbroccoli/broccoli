import { todayInUtc } from "@getbroccoli/sdk/dates";
import type { Tx } from "@getbroccoli/sdk/db";
import { type Employee, employeeNotFound } from "@getbroccoli/sdk/employees";
import type { HistoryLine } from "@getbroccoli/sdk/records";
import type { SecurityContext } from "@getbroccoli/sdk/security";

import { createRecordHistoryService } from "../../../core/records";
import { employeeRepository, employmentRepository } from "../db";
import { employeeChanges, employmentDatesOf, managerChanges } from "../domain";
import { movedDepartment, movedLocation } from "./employeeMoves";

const recordHistory = createRecordHistoryService();

/**
 * Deletes the employee, recording what they held as a deletion line, and clears their reports'
 * manager with a line each; refuses an employee deleted meanwhile.
 */
export async function deleteWithHistory(
  ctx: SecurityContext,
  tx: Tx,
  employeeId: string,
  reason: string | null,
): Promise<{ historyId: string; reportHistoryLines: HistoryLine[] }> {
  const employments = employmentRepository(tx);
  // First, as a manager change takes it, so the manager read below is the one being removed.
  await employments.lockForWrites();
  const manager = await findManagerOf(tx, employeeId);
  const dates = employmentDatesOf(
    (await employments.findPeriods([employeeId])).get(employeeId) ?? [],
  );
  // Before the delete: its foreign key would clear them too, but without saying whose.
  const reportIds = await employments.clearManager(employeeId);
  const deleted = await employeeRepository(tx).delete(employeeId);
  if (!deleted) {
    throw employeeNotFound();
  }
  if (reportIds.length > 0) {
    tx.publish("employees.manager_changed", {
      employeeIds: reportIds,
      previousManagerId: employeeId,
    });
  }
  const [line] = await recordHistory.append(ctx, tx, {
    recordType: "employee",
    operation: "DELETED",
    cause: { kind: "EDITED_DIRECTLY" },
    reason,
    records: [
      {
        recordId: employeeId,
        changes: [
          ...employeeChanges({ ...deleted, ...dates }, null),
          ...(await movedLocation(tx, deleted.locationId, null)),
          ...(await movedDepartment(tx, deleted.departmentId, null)),
          ...managerChanges(manager, null),
        ],
      },
    ],
  });
  return {
    historyId: line!.id,
    reportHistoryLines: await updateReportHistory(ctx, tx, deleted, reportIds),
  };
}

async function findManagerOf(tx: Tx, employeeId: string): Promise<Employee | null> {
  const managerIds = await employmentRepository(tx).findManagerIds([employeeId], todayInUtc());
  const managerId = managerIds.get(employeeId);
  return managerId ? employeeRepository(tx).findById(managerId) : null;
}

/**
 * The removed person's reports are left without a manager. Writes a "manager removed" line on
 * each report's own history, so the change shows there, and returns the lines for their open panels.
 */
async function updateReportHistory(
  ctx: SecurityContext,
  tx: Tx,
  manager: Employee,
  reportIds: readonly string[],
): Promise<HistoryLine[]> {
  if (reportIds.length === 0) {
    return [];
  }
  return recordHistory.append(ctx, tx, {
    recordType: "employee",
    operation: "UPDATED",
    // The removed manager is in each line's `manager` change; a ref would only repeat them.
    cause: { kind: "MANAGER_REMOVED" },
    records: reportIds.map((recordId) => ({ recordId, changes: managerChanges(manager, null) })),
  });
}
