import { invalidInput } from "@getbroccoli/sdk";
import { parseUuid } from "@getbroccoli/sdk";
import { type CalendarDate, todayInUtc } from "@getbroccoli/sdk/dates";
import type { Tx } from "@getbroccoli/sdk/db";
import type { CustomFieldValues } from "@getbroccoli/sdk/customFields";
import type { ModuleDependencies } from "@getbroccoli/sdk/module";
import {
  isInRecordScope,
  type RecordAction,
  type SecurityContext,
} from "@getbroccoli/sdk/security";
import { type Employee, employeeNotFound } from "@getbroccoli/sdk/employees";
import type { FieldChange, HistoryLine } from "@getbroccoli/sdk/records";

import type { CustomFields } from "../../../core/customFields";
import {
  createRecordHistoryService,
  parseChangeReason,
  withReasonGuard,
} from "../../../core/records";
import { normalizeImage, type RasterImage } from "../../../utils";
import { type EmployeeRepository, employeeRepository, employmentRepository } from "../db";
import {
  EmailTakenError,
  EmployeeHasDocumentsError,
  employeeChanges,
  fieldsSent,
  type EmployeeUpdateInput,
  managerChanges,
  type NewEmployee,
  type NewEmployeeInput,
  parseEmployeeUpdate,
  parseNewEmployee,
} from "../domain";
import { changeCustomFields } from "./changeCustomFields";
import { employeeDirectory } from "./employeeDirectory";
import { holdDepartment, holdLocation, movedDepartment, movedLocation } from "./employeeMoves";
import { changeManagers } from "./employeeManagerService";
import { readableResult } from "./readableResult";
import { recordCreatedEmployees } from "./recordCreatedEmployees";

const recordHistory = createRecordHistoryService();

/** The largest photo Broccoli accepts for an employee. */
export const MAX_AVATAR_BYTES = 5 * 1024 * 1024;

/** Adds, changes and removes employees, each in one transaction with its history lines. */
export interface EmployeeService {
  /** Adds an employee, on their location's default terms if it has any; returns null when the caller may not read them. */
  createEmployee: (
    ctx: SecurityContext,
    input: NewEmployeeInput & { locationId?: string | null },
  ) => Promise<Employee | null>;
  /**
   * Changes the fields an update sends and records the change in the employee's history, and
   * returns the line. A save that changes nothing records nothing; the last save of a field wins.
   * Refuses an unknown id with NOT_FOUND. The employee and line are null when the caller may not
   * read the employee.
   */
  updateEmployee: (
    ctx: SecurityContext,
    input: EmployeeUpdateInput & { id: string },
  ) => Promise<{ employee: Employee | null; historyLine: HistoryLine | null }>;
  /**
   * Replaces an employee's avatar with an uploaded image and records that it changed. Refuses
   * bytes that are no usable image. Returns like `updateEmployee`.
   */
  saveAvatar: (
    ctx: SecurityContext,
    input: { id: string; bytes: Buffer },
  ) => Promise<{ employee: Employee | null; historyLine: HistoryLine | null }>;
  /** Removes an employee's avatar, recording nothing without one. Returns like `updateEmployee`. */
  removeAvatar: (
    ctx: SecurityContext,
    input: { id: string },
  ) => Promise<{ employee: Employee | null; historyLine: HistoryLine | null }>;
  /**
   * Removes an employee and their avatar and records what they held, their manager too, as a
   * deletion line; their history stays. Their reports are left without a manager, with a line
   * each, which it returns, those of reports the caller may read, with the deleted employee's id.
   * Refuses an unknown id with NOT_FOUND.
   */
  deleteEmployee: (
    ctx: SecurityContext,
    input: { id: string; changeReason?: string | null },
  ) => Promise<{ deletedEmployeeId: string; reportHistoryLines: HistoryLine[] }>;
}

export function createEmployeeService({
  transact,
  logger,
  customFields,
}: Pick<ModuleDependencies, "transact" | "logger"> & {
  customFields: CustomFields;
}): EmployeeService {
  const replaceAvatar = async (
    ctx: SecurityContext,
    employeeId: string,
    avatar: RasterImage | null,
  ) => {
    const { employee, historyLine } = await transact((tx) =>
      replaceAvatarWithHistory(ctx, tx, employeeId, avatar),
    );
    if (historyLine) {
      logEmployeeUpdate(logger, employeeId, historyLine);
    }
    return readableResult(ctx, employee, historyLine);
  };

  return {
    async createEmployee(ctx, input) {
      ctx.requireEveryRecord("employee", "create");
      const newEmployee = parseNewEmployee(input);
      try {
        const employee = await transact(async (tx) => {
          // Before the location, in the order an update takes them, so they cannot deadlock.
          await employmentRepository(tx).lockForWrites();
          const locationId = (await holdLocation(tx, input.locationId ?? null))?.id ?? null;
          const employee = await employeeRepository(tx).insert({ ...newEmployee, locationId });
          await recordCreatedEmployees(ctx, tx, [employee], { kind: "EDITED_DIRECTLY" });
          return employee;
        });
        logger.info({ employeeId: employee.id }, "Added an employee");
        return (await readableResult(ctx, employee, null)).employee;
      } catch (error) {
        if (error instanceof EmailTakenError) {
          throw invalidInput([{ field: "email", code: "taken" }]);
        }
        throw error;
      }
    },
    async updateEmployee(ctx, { id, ...input }) {
      const employeeId = parseUuid(id) ?? refuseEmployeeId(ctx, "update");
      const sent = fieldsSent(input);
      const sensitiveFields = customFields.sensitiveFieldIds("employee");
      await ctx.requireWrite("employee", [employeeId], sent, { sensitiveFields });
      const { changes, managerId, locationId, departmentId, reason } = parseEmployeeUpdate(input);
      const { employee, historyLine } = await transact(async (tx) => {
        // Before the employee row and the location, in the order a deletion or reset takes them, so they cannot deadlock.
        await employmentRepository(tx).lockForWrites();
        // The reporting line may have changed while the update waited for the lock.
        const directory = employeeDirectory(tx);
        await ctx.requireWrite("employee", [employeeId], sent, { sensitiveFields, directory });
        const custom = await changeCustomFields(
          ctx,
          tx,
          customFields,
          employeeId,
          input.fields ?? [],
        );
        const { startDate, ...fields } = changes;
        const location = locationId === undefined ? undefined : await holdLocation(tx, locationId);
        const department =
          departmentId === undefined ? undefined : await holdDepartment(tx, departmentId);
        const { before, after } = await saveChanges(employeeRepository(tx), employeeId, {
          ...fields,
          ...(location !== undefined && { locationId: location?.id ?? null }),
          ...(department !== undefined && { departmentId: department?.id ?? null }),
          ...custom.saved,
        });
        const changed = [
          ...employeeChanges(before, after),
          ...(location === undefined ? [] : await movedLocation(tx, before.locationId, location)),
          ...(department === undefined
            ? []
            : await movedDepartment(tx, before.departmentId, department)),
          ...(startDate === undefined ? [] : await changeStartDate(tx, employeeId, startDate)),
          ...(managerId === undefined
            ? []
            : (await changeManagers(tx, [employeeId], managerId)).get(employeeId)!),
          ...custom.changes,
        ];
        return {
          employee: after,
          historyLine: await appendUpdate(ctx, tx, employeeId, changed, reason, custom.reasonGuard),
        };
      });
      if (historyLine) {
        logEmployeeUpdate(logger, employeeId, historyLine);
      }
      return readableResult(ctx, employee, historyLine);
    },
    async saveAvatar(ctx, { id, bytes }) {
      const employeeId = parseUuid(id) ?? refuseEmployeeId(ctx, "update");
      await ctx.requireWrite("employee", [employeeId], ["avatar"]);
      const avatar = await normalizeImage(bytes, { maxBytes: MAX_AVATAR_BYTES });
      if (!avatar) {
        throw invalidInput([{ field: "avatar", code: "invalid" }]);
      }
      return replaceAvatar(ctx, employeeId, avatar);
    },
    async removeAvatar(ctx, { id }) {
      const employeeId = parseUuid(id) ?? refuseEmployeeId(ctx, "update");
      await ctx.requireWrite("employee", [employeeId], ["avatar"]);
      return replaceAvatar(ctx, employeeId, null);
    },
    async deleteEmployee(ctx, { id, changeReason }) {
      // Deleting someone also deletes their account and invite, which stay the signed-in user's call.
      ctx.requireOwnIdentity();
      const reason = parseChangeReason(changeReason);
      const employeeId = parseUuid(id) ?? refuseEmployeeId(ctx, "delete");
      await ctx.requireInScope("employee", "delete", employeeId);
      const { historyId, reportHistoryLines } = await transact((tx) =>
        deleteWithHistory(ctx, tx, employeeId, reason),
      ).catch((error: unknown) => {
        if (error instanceof EmployeeHasDocumentsError) {
          logger.warn({ reason: "HAS_DOCUMENTS", employeeId }, "Employee delete refused");
        }
        throw error;
      });
      logger.info({ employeeId, historyId }, "Deleted an employee");
      if (reportHistoryLines.length > 0) {
        const reportCount = reportHistoryLines.length;
        logger.info({ employeeId, reportCount }, "Cleared the manager of reports");
      }
      const scope = await ctx.recordScope("employee", "read");
      return {
        deletedEmployeeId: employeeId,
        reportHistoryLines: reportHistoryLines.filter(({ recordId }) =>
          isInRecordScope(scope, recordId),
        ),
      };
    },
  };
}

/**
 * Replaces the employee's avatar, or removes it with null, recording that it changed but no file
 * ids, as the replaced file is gone; refuses an employee deleted meanwhile.
 */
async function replaceAvatarWithHistory(
  ctx: SecurityContext,
  tx: Tx,
  employeeId: string,
  avatar: RasterImage | null,
): Promise<{ employee: Employee; historyLine: HistoryLine | null }> {
  await employmentRepository(tx).lockForWrites();
  // The reporting line may have changed while the update waited for the lock.
  const directory = employeeDirectory(tx);
  await ctx.requireWrite("employee", [employeeId], ["avatar"], { directory });
  const saved = await employeeRepository(tx).replaceAvatar(employeeId, avatar);
  if (!saved) {
    throw employeeNotFound();
  }
  const changed = saved.before.avatarFileId !== saved.after.avatarFileId;
  const changes = changed ? [{ field: "avatar", oldValue: null, newValue: null }] : [];
  return {
    employee: saved.after,
    historyLine: await appendUpdate(ctx, tx, employeeId, changes, null, []),
  };
}

/**
 * Deletes the employee, recording what they held as a deletion line, and clears their reports'
 * manager with a line each; refuses an employee deleted meanwhile.
 */
async function deleteWithHistory(
  ctx: SecurityContext,
  tx: Tx,
  employeeId: string,
  reason: string | null,
): Promise<{ historyId: string; reportHistoryLines: HistoryLine[] }> {
  const employments = employmentRepository(tx);
  // First, as a manager change takes it, so the manager read below is the one being removed.
  await employments.lockForWrites();
  const manager = await findManagerOf(tx, employeeId);
  const startDate = (await employments.findStartDates([employeeId])).get(employeeId) ?? null;
  // Before the delete: its foreign key would clear them too, but without saying whose.
  const reportIds = await employments.clearManager(employeeId);
  const deleted = await employeeRepository(tx).delete(employeeId);
  if (!deleted) {
    throw employeeNotFound();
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
          ...employeeChanges({ ...deleted, startDate }, null),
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

/** Moves the employee's start date and returns the history change; refuses an employee deleted meanwhile. */
async function changeStartDate(
  tx: Tx,
  employeeId: string,
  startDate: CalendarDate | null,
): Promise<FieldChange[]> {
  const employments = employmentRepository(tx);
  // In the order an update takes them, so the read sees a start date committed while it waited.
  await employments.lockForWrites();
  await employeeRepository(tx).lockByIds([employeeId]);
  const startDates = await employments.findStartDates([employeeId]);
  if (!startDates.has(employeeId)) {
    throw employeeNotFound();
  }
  const before = startDates.get(employeeId)!;
  if (before !== startDate) {
    await employments.setStartDate(employeeId, startDate);
    tx.publish("employees.start_date_changed", {
      employeeId,
      startDate,
      previousStartDate: before,
    });
  }
  return employeeChanges({ startDate: before }, { startDate });
}

/** Appends the update's history line, its reason guarded by `reasonGuard`, or none for an update that changed nothing. */
async function appendUpdate(
  ctx: SecurityContext,
  tx: Tx,
  employeeId: string,
  changes: FieldChange[],
  reason: string | null,
  reasonGuard: readonly string[],
): Promise<HistoryLine | null> {
  if (changes.length === 0) return null;
  const [line] = await recordHistory.append(ctx, tx, {
    recordType: "employee",
    operation: "UPDATED",
    cause: { kind: "EDITED_DIRECTLY" },
    reason,
    records: [{ recordId: employeeId, changes: withReasonGuard(changes, reasonGuard) }],
  });
  return line!;
}

/** The employee before and after saving `changes`; refuses an unknown employee or a taken email. */
async function saveChanges(
  employees: EmployeeRepository,
  employeeId: string,
  changes: Partial<
    Omit<NewEmployee, "startDate"> &
      Pick<Employee, "locationId" | "departmentId"> & { fields: CustomFieldValues }
  >,
): Promise<{ before: Employee; after: Employee }> {
  if (Object.keys(changes).length === 0) {
    const employee = await employees.findById(employeeId);
    if (!employee) {
      throw employeeNotFound();
    }
    return { before: employee, after: employee };
  }
  try {
    const saved = await employees.update(employeeId, changes);
    if (!saved) {
      throw employeeNotFound();
    }
    return saved;
  } catch (error) {
    if (error instanceof EmailTakenError) {
      throw invalidInput([{ field: "email", code: "taken" }]);
    }
    throw error;
  }
}

function fieldsOf(line: HistoryLine): string[] {
  return line.changes.map(({ field }) => field);
}

/** Records the fields an employee update changed, once it committed. */
function logEmployeeUpdate(
  logger: ModuleDependencies["logger"],
  employeeId: string,
  line: HistoryLine,
): void {
  logger.info({ employeeId, historyId: line.id, fields: fieldsOf(line) }, "Updated an employee");
}

/** Never returns: refuses an employee id that is no uuid, after the caller may act on every employee. */
function refuseEmployeeId(ctx: SecurityContext, action: RecordAction): never {
  ctx.requireEveryRecord("employee", action);
  throw employeeNotFound();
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
