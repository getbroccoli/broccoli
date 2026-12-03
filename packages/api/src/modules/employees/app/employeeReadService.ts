import { ApplicationError } from "@broccoli/sdk";
import { parseUuid } from "@broccoli/sdk";
import type { CalendarDate } from "@broccoli/sdk/dates";
import type { ModuleDependencies } from "@broccoli/sdk/module";
import { isInRecordScope, type SecurityContext } from "@broccoli/sdk/security";
import type { Connection, PageArgs } from "@broccoli/sdk/db";
import type { Employee } from "@broccoli/sdk/employees";
import type { HistoryLine } from "@broccoli/sdk/records";

import { createFileStorageService, type StoredFile } from "../../../core/files";
import { type ListArgs, paginate, parseSearch } from "../../../core/pagination";
import { createRecordHistoryReaderService } from "../../../core/records";
import { EMPLOYEE_SORT_VALUES, employeeRepository, employmentRepository } from "../db";
import type { EmployeeOrder, EmployeeOrderField } from "../domain";
import { employeeRecordType } from "./employeeRecordType";

const fileStorage = createFileStorageService();

export interface EmployeeListArgs extends ListArgs<EmployeeOrderField> {
  filter?: { search?: string | null } | null;
}

/** Reads employees, their start dates, history and avatars, as far as the caller may read them. */
export interface EmployeeReadService {
  /** The employee with this id, or null when there is none. */
  readEmployee: (ctx: SecurityContext, id: string) => Promise<Employee | null>;
  /** The signed-in user's own employee; null for a user without one, such as the owner. */
  readMyEmployee: (ctx: SecurityContext) => Promise<Employee | null>;
  /** The employees the caller may read, sorted by name unless ordered otherwise and filtered, one page at a time. */
  listEmployees: (ctx: SecurityContext, args: EmployeeListArgs) => Promise<Connection<Employee>>;
  /** Each employee among these ids, by id; left out when there is none or the caller may not read them. */
  readEmployees: (
    ctx: SecurityContext,
    employeeIds: readonly string[],
  ) => Promise<Map<string, Employee>>;
  /** Each employee's start date, by the id asked for; left out when the caller may not read the employee. */
  readStartDates: (
    ctx: SecurityContext,
    employeeIds: readonly string[],
  ) => Promise<Map<string, CalendarDate | null>>;
  /** An employee's history, newest first, also after the employee is deleted; read as `recordHistory` reads it. */
  readEmployeeHistory: (
    ctx: SecurityContext,
    employeeId: string,
    args: PageArgs,
  ) => Promise<Connection<HistoryLine>>;
  /** The avatar file with this id, or null when it is no employee's avatar. */
  readAvatar: (ctx: SecurityContext, fileId: string) => Promise<StoredFile | null>;
}

export function createEmployeeReadService({
  orm,
}: Pick<ModuleDependencies, "orm">): EmployeeReadService {
  const employees = employeeRepository(orm);
  const history = createRecordHistoryReaderService(orm, { employee: employeeRecordType(orm) });
  return {
    async readEmployee(ctx, id) {
      const employeeId = parseUuid(id);
      if (!employeeId) {
        ctx.requireEveryRecord("employee", "read");
        return null;
      }
      await ctx.requireInScope("employee", "read", employeeId);
      return employees.findById(employeeId);
    },
    async readMyEmployee(ctx) {
      const employeeId = ctx.user?.employeeId;
      return employeeId ? employees.findById(employeeId) : null;
    },
    async listEmployees(ctx, { filter, ...listArgs }) {
      const scope = await ctx.recordScope("employee", "read");
      const search = parseSearch(filter?.search);
      return paginate(listArgs, {
        order: DEFAULT_ORDER,
        keysetValues: EMPLOYEE_SORT_VALUES,
        fetch: (query) => employees.findPage({ ...query, search, scope }),
      });
    },
    async readEmployees(ctx, employeeIds) {
      const scope = await ctx.recordScope("employee", "read");
      const ids = employeeIds.flatMap((askedId) => {
        const id = parseUuid(askedId);
        return id && isInRecordScope(scope, id) ? [id] : [];
      });
      const found = await employees.findByIds(ids);
      return new Map(found.map((employee) => [employee.id, employee]));
    },
    async readStartDates(ctx, employeeIds) {
      const scope = await ctx.recordScope("employee", "read");
      const asked = employeeIds.flatMap((askedId) => {
        const id = parseUuid(askedId);
        return id && isInRecordScope(scope, id) ? [{ askedId, id }] : [];
      });
      const startDates = await employmentRepository(orm).findStartDates(asked.map(({ id }) => id));
      return new Map(
        asked.flatMap(({ askedId, id }) =>
          startDates.has(id) ? [[askedId, startDates.get(id)!] as const] : [],
        ),
      );
    },
    readEmployeeHistory: (ctx, employeeId, args) =>
      history.readHistory(ctx, "employee", employeeId, args),
    async readAvatar(ctx, fileId) {
      const id = parseUuid(fileId);
      const employeeIds = id ? await employees.findIdsByAvatar(id) : [];
      if (!id || employeeIds.length === 0) {
        ctx.requireEveryRecord("employee", "read");
        return null;
      }
      // Imported people can share a photo: any of them in scope makes it readable.
      const scope = await ctx.recordScope("employee", "read");
      if (!employeeIds.some((employeeId) => isInRecordScope(scope, employeeId))) {
        throw new ApplicationError("FORBIDDEN", "You are not allowed to do this.");
      }
      return fileStorage.readFile(orm, id);
    },
  };
}

const DEFAULT_ORDER: EmployeeOrder = { field: "NAME", direction: "ASC" };
