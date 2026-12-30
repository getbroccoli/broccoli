import { ApplicationError, invalidInput, parseUuid } from "@getbroccoli/sdk";
import { type CalendarDate, daysBetween } from "@getbroccoli/sdk/dates";
import {
  type Connection,
  type ListArgs,
  type Orm,
  type PageArgs,
  paginate,
} from "@getbroccoli/sdk/db";
import type { ModuleDependencies } from "@getbroccoli/sdk/module";
import { isInRecordScope, type SecurityContext } from "@getbroccoli/sdk/security";
import { type Employee, parseDateField } from "@getbroccoli/sdk/employees";
import type { HistoryLine, RecordTypeRegistry } from "@getbroccoli/sdk/records";

import type { CustomField, CustomFields } from "../../../core/customFields";
import { createFileStorageService, type StoredFile } from "../../../core/files";
import { parseSearch } from "../../../core/pagination";
import {
  assertRecordFilterCount,
  createRecordHistoryReaderService,
  type RecordFieldFilterInput,
} from "../../../core/records";
import {
  type DepartmentCount,
  type EmployeeFilterQuery,
  employeeRepository,
  findEmployeeNamesByUserIds,
  findWorkAnniversaries,
  employeeSortValues,
  employmentRepository,
  WORK_ANNIVERSARY_SORT_VALUES,
  type WorkAnniversary,
} from "../db";
import {
  type EmployeeOrder,
  type EmployeeOrderField,
  employmentDatesOf,
  startDaysMarked,
} from "../domain";
import { isBuiltInEmployeeFilter, parseEmployeeConditions } from "./parseEmployeeConditions";
import { employeeRecordType } from "./employeeRecordType";
import { withReadableEndDate } from "./withReadableEndDate";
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
  /** Whether the caller may add people, as `createEmployee` checks. */
  canCreateEmployee: (ctx: SecurityContext) => Promise<boolean>;
  /** The employees the caller may read, sorted by name unless ordered otherwise and filtered, one page at a time. */
  listEmployees: (ctx: SecurityContext, args: EmployeeListArgs) => Promise<Connection<Employee>>;
  /** Each employee among these ids, by id; left out when there is none or the caller may not read them. */
  readEmployees: (
    ctx: SecurityContext,
    employeeIds: readonly string[],
  ) => Promise<Map<string, Employee>>;
  /**
   * How many of the employees `listEmployees` would list with this filter are in each department,
   * by department name ignoring case, with the employees in none last.
   */
  countByDepartment: (
    ctx: SecurityContext,
    filter: EmployeeListArgs["filter"],
  ) => Promise<DepartmentCount[]>;
  /**
   * The first days and work anniversaries from `from` to `until`, both included and at most
   * 62 days, of the people the caller may read, by date, then name.
   */
  listWorkAnniversaries: (
    ctx: SecurityContext,
    args: PageArgs & { from: string; until: string },
  ) => Promise<Connection<WorkAnniversary>>;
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
  /** Each employee's leaving day, the end of their latest employment, by the id asked for; see `Employees.readLeavingDates`. */
  readLeavingDates: (
    ctx: SecurityContext,
    employeeIds: readonly string[],
  ) => Promise<Map<string, CalendarDate>>;
  /** `readLeavingDates`, only for the people whose end date `withReadableEndDate` lets the caller see. */
  readEndDates: (
    ctx: SecurityContext,
    employeeIds: readonly string[],
  ) => Promise<Map<string, CalendarDate>>;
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
  recordTypes = () => ({ employee: employeeRecordType(orm) }),
}: Pick<ModuleDependencies, "orm"> & {
  /** The custom fields the list filters and sorts by; without them, it refuses every one. */
  customFields?: CustomFields;
  /** Every record type a history line may name; without them, no history tells of a document. */
  recordTypes?: () => RecordTypeRegistry;
}): EmployeeReadService {
  const employees = employeeRepository(orm);

  /** The list's filters as the repository takes them, and the custom fields they and a sort need. */
  async function filterQuery(
    ctx: SecurityContext,
    filter: EmployeeListArgs["filter"],
    sortsByCustomField: boolean,
  ): Promise<{ filters: EmployeeFilterQuery; fields: readonly CustomField[] }> {
    const scope = await requireEmployeeRead(ctx);
    const askedPermissionProfile = filter?.permissionProfile;
    if (askedPermissionProfile != null) {
      ctx.requireOwnIdentity();
      ctx.require("MANAGE_PERMISSIONS");
    }
    const fieldFilters = filter?.fields ?? [];
    assertRecordFilterCount(fieldFilters);
    const fields =
      sortsByCustomField || fieldFilters.some(({ field }) => !isBuiltInEmployeeFilter(field))
        ? ((await customFields?.readableCustomFields(ctx, "employee", scope)) ?? [])
        : [];
    const conditions = await parseEmployeeConditions(
      orm,
      fieldFilters,
      fields,
      ctx.user?.employeeId ?? null,
    );
    return {
      filters: {
        search: parseSearch(filter?.search),
        scope,
        permissionProfile: askedPermissionProfile ?? undefined,
        conditions,
      },
      fields,
    };
  }

  return {
    async canCreateEmployee(ctx) {
      return (await ctx.recordScope("employee", "create")) === "all";
    },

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
      const sortsByCustomField = listArgs.orderBy?.field === "CUSTOM_FIELD";
      const { fields, filters } = await filterQuery(ctx, filter, sortsByCustomField);
      const sortField = sortsByCustomField
        ? parseOrderField(fields, listArgs.orderBy?.customFieldId)
        : null;
      return paginate(listArgs, {
        order: DEFAULT_ORDER,
        keysetValues: employeeSortValues(sortField),
        fetch: (query) => employees.findPage({ ...query, ...filters, sortField }),
      });
    },
    async countByDepartment(ctx, filter) {
      const { filters } = await filterQuery(ctx, filter, false);
      return employees.countByDepartment(filters);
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
    async listWorkAnniversaries(ctx, { from, until, ...page }) {
      const scope = await requireEmployeeRead(ctx);
      const marked = startDaysMarked(...parseAnniversaryRange(from, until));
      return paginate(page, {
        order: { field: "DATE", direction: "ASC" },
        keysetValues: WORK_ANNIVERSARY_SORT_VALUES,
        fetch: (query) => findWorkAnniversaries(orm, { ...query, marked, scope }),
      });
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
    readLeavingDates: (ctx, employeeIds) => readLeavingDates(ctx, orm, employeeIds),
    async readEndDates(ctx, employeeIds) {
      const readable = await withReadableEndDate(ctx, orm, employeeIds);
      return readLeavingDates(ctx, orm, [...readable]);
    },
    readEmployeeHistory: (ctx, employeeId, args) =>
      createRecordHistoryReaderService(orm, recordTypes()).readHistory(
        ctx,
        "employee",
        employeeId,
        args,
      ),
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

async function readLeavingDates(
  ctx: SecurityContext,
  orm: Orm,
  employeeIds: readonly string[],
): Promise<Map<string, CalendarDate>> {
  const scope = await ctx.recordScope("employee", "read");
  const asked = employeeIds.flatMap((askedId) => {
    const id = parseUuid(askedId);
    return id && isInRecordScope(scope, id) ? [{ askedId, id }] : [];
  });
  const periods = await employmentRepository(orm).findPeriods(asked.map(({ id }) => id));
  return new Map(
    asked.flatMap(({ askedId, id }) => {
      const { endDate } = employmentDatesOf(periods.get(id) ?? []);
      return endDate ? [[askedId, endDate] as const] : [];
    }),
  );
}

/** As far as who's out reads. */
const MAX_ANNIVERSARY_DAYS = 62;

function parseAnniversaryRange(from: string, until: string): [CalendarDate, CalendarDate] {
  const range: [CalendarDate, CalendarDate] = [
    parseDateField("from", from),
    parseDateField("until", until),
  ];
  const days = daysBetween(...range) + 1;
  if (days < 1) throw invalidInput([{ field: "until", code: "before_from" }]);
  if (days > MAX_ANNIVERSARY_DAYS) throw invalidInput([{ field: "until", code: "too_long" }]);
  return range;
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
