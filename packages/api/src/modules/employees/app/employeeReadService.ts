import { ApplicationError, invalidInput, parseUuid } from "@getbroccoli/sdk";
import type { CalendarDate } from "@getbroccoli/sdk/dates";
import type { ModuleDependencies } from "@getbroccoli/sdk/module";
import { isInRecordScope, type SecurityContext } from "@getbroccoli/sdk/security";
import type { Connection, PageArgs } from "@getbroccoli/sdk/db";
import type { Employee } from "@getbroccoli/sdk/employees";
import type { HistoryLine } from "@getbroccoli/sdk/records";

import type { CustomField, CustomFields } from "../../../core/customFields";
import { createFileStorageService, type StoredFile } from "../../../core/files";
import { type ListArgs, paginate } from "@getbroccoli/sdk/db";
import { parseSearch } from "../../../core/pagination";
import {
  assertRecordFilterCount,
  createRecordHistoryReaderService,
  type RecordFieldFilterInput,
} from "../../../core/records";
import {
  employeeRepository,
  findEmployeeNamesByUserIds,
  employeeSortValues,
  employmentRepository,
} from "../db";
import type { EmployeeOrder, EmployeeOrderField } from "../domain";
import { isBuiltInEmployeeFilter, parseEmployeeConditions } from "./parseEmployeeConditions";
import { employeeRecordType } from "./employeeRecordType";
import { requireEmployeeRead } from "./requireEmployeeRead";

const fileStorage = createFileStorageService();

export interface EmployeeListArgs extends ListArgs<EmployeeOrderField> {
  /** `customFieldId` names the field a `CUSTOM_FIELD` order sorts by. */
  orderBy?:
    | (NonNullable<ListArgs<EmployeeOrderField>["orderBy"]> & { customFieldId?: string | null })
    | null;
  /** `fields`: built-in and custom field filters, every one of which must match. */
  filter?: {
    search?: string | null;
    /** The permission profile whose holders to list; a key nobody holds lists nobody. */
    permissionProfile?: string | null;
    fields?: readonly RecordFieldFilterInput[] | null;
  } | null;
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
  /** How many people the instance has, for counts shown beside assignments; needs a read of every employee. */
  countPeople: (ctx: SecurityContext) => Promise<number>;
  /**
   * The full name of each user's linked employee, by user id, for naming who did something;
   * users without one are left out.
   */
  readEmployeeNamesByUserIds: (
    ctx: SecurityContext,
    userIds: readonly string[],
  ) => Promise<Map<string, string>>;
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
  customFields,
}: Pick<ModuleDependencies, "orm"> & {
  /** The custom fields the list filters and sorts by; without them, it refuses every one. */
  customFields?: CustomFields;
}): EmployeeReadService {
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
    async readEmployeeNamesByUserIds(ctx, userIds) {
      if (!ctx.user) throw new ApplicationError("UNAUTHENTICATED", "Sign in to do this.");
      return findEmployeeNamesByUserIds(orm, userIds);
    },

    async readMyEmployee(ctx) {
      const employeeId = ctx.user?.employeeId;
      return employeeId ? employees.findById(employeeId) : null;
    },
    async listEmployees(ctx, { filter, ...listArgs }) {
      const scope = await requireEmployeeRead(ctx);
      const search = parseSearch(filter?.search);
      const askedPermissionProfile = filter?.permissionProfile;
      if (askedPermissionProfile != null) {
        ctx.requireOwnIdentity();
        ctx.require("MANAGE_PERMISSIONS");
      }
      const permissionProfile = askedPermissionProfile ?? undefined;
      const filters = filter?.fields ?? [];
      assertRecordFilterCount(filters);
      const sortsByCustomField = listArgs.orderBy?.field === "CUSTOM_FIELD";
      const fields =
        sortsByCustomField || filters.some(({ field }) => !isBuiltInEmployeeFilter(field))
          ? ((await customFields?.readableCustomFields(ctx, "employee", scope)) ?? [])
          : [];
      const conditions = await parseEmployeeConditions(
        orm,
        filters,
        fields,
        ctx.user?.employeeId ?? null,
      );
      const sortField = sortsByCustomField
        ? parseOrderField(fields, listArgs.orderBy?.customFieldId)
        : null;
      return paginate(listArgs, {
        order: DEFAULT_ORDER,
        keysetValues: employeeSortValues(sortField),
        fetch: (query) =>
          employees.findPage({
            ...query,
            search,
            scope,
            permissionProfile,
            conditions,
            sortField,
          }),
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
    async countPeople(ctx) {
      ctx.requireEveryRecord("employee", "read");
      return employees.count();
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

/** The requested sort field must be readable. */
function parseOrderField(
  readable: readonly CustomField[],
  fieldId: string | null | undefined,
): CustomField {
  const field = readable.find(({ id }) => id === fieldId);
  if (!field) throw invalidInput([{ field: "orderBy.customFieldId", code: "not_found" }]);
  return field;
}
