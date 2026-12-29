import { ApplicationError } from "@getbroccoli/sdk";
import { addDays, type CalendarDate } from "@getbroccoli/sdk/dates";
import { ormOf } from "@getbroccoli/sdk/db";
import { and, asc, eq, inArray, isNotNull, ne } from "drizzle-orm";
import { PrincipalSecurityContext } from "@getbroccoli/sdk/security";
import type { Employees } from "@getbroccoli/sdk/employees";
import type { BankHolidays } from "@getbroccoli/sdk/bankHolidays";
import { userPermissionProfiles } from "../../../core/security";

import {
  type IsWorkingDay,
  MAX_SEARCH_DAYS,
  type PeoplePort,
  type WorkingCalendarsPort,
  workingDaysOf,
} from "../../../core/processes";
import { employeeDirectory } from "../app";
import { employees as employeesTable, employmentRepository } from "../db";
import { hasLeftBefore } from "../domain";

/** Processes read people through this: whom a run is about, their managers and the owner. */
export function createPeopleAdapter({ employees }: { employees: Employees }): PeoplePort {
  return {
    async readPeople(tx, employeeIds) {
      const found = [...(await employees.trusted(tx).read(employeeIds)).values()];
      const startDates = await employmentRepository(tx).findStartDates(found.map(({ id }) => id));
      return new Map(
        found.map(({ id, firstName }) => [
          id,
          { id, firstName, startDate: startDates.get(id) ?? null },
        ]),
      );
    },
    async readManagersOn(tx, { employeeIds, date }) {
      const employments = employmentRepository(tx);
      const managersAbove = await employments.findManagersAbove(employeeIds, date);
      const periods = await employments.findPeriods([
        ...new Set([...managersAbove.values()].flat()),
      ]);
      return new Map(
        [...managersAbove].flatMap(([employeeId, managerIds]) => {
          const employed = managerIds.find((id) => !hasLeftBefore(date, periods.get(id)));
          return employed ? [[employeeId, employed] as const] : [];
        }),
      );
    },
    readOwner: (tx) => employeeDirectory(tx).ownersEmployeeId(),
    async readOtherAdmins(tx, { excluding, date }) {
      const rows = await ormOf(tx)
        .select({ id: employeesTable.id })
        .from(employeesTable)
        .innerJoin(userPermissionProfiles, eq(userPermissionProfiles.userId, employeesTable.userId))
        .where(
          and(
            eq(userPermissionProfiles.profile, "ADMIN"),
            excluding ? ne(employeesTable.id, excluding) : undefined,
          ),
        )
        .orderBy(asc(employeesTable.createdAt), asc(employeesTable.id));
      const adminIds = rows.map(({ id }) => id);
      const periods = await employmentRepository(tx).findPeriods(adminIds);
      return adminIds.filter((id) => !hasLeftBefore(date, periods.get(id)));
    },
    async readPeopleWhoCanSignIn(tx, employeeIds) {
      if (employeeIds.length === 0) return new Set();
      const rows = await ormOf(tx)
        .select({ id: employeesTable.id })
        .from(employeesTable)
        .where(and(inArray(employeesTable.id, [...employeeIds]), isNotNull(employeesTable.userId)));
      return new Set(rows.map(({ id }) => id));
    },
  };
}

/** Processes count business days through this: people's working weeks and bank holidays. */
export function createWorkingCalendarsAdapter({
  employees,
  bankHolidays,
}: {
  employees: Employees;
  bankHolidays: BankHolidays;
}): WorkingCalendarsPort {
  return {
    async readWorkingDays(tx, { employeeIds, days }) {
      if (employeeIds.length === 0) return new Map();
      const sorted = [...days].sort();
      const from = addDays(sorted[0]!, -MAX_SEARCH_DAYS);
      const until = addDays(sorted.at(-1)!, MAX_SEARCH_DAYS);
      const weeksByEmployee = await employees.trusted(tx).readWorkingWeeks({
        employeeIds,
        from,
        until,
      });
      const calendarNames = [
        ...new Set(
          [...weeksByEmployee.values()].flatMap((weeks) =>
            weeks.flatMap(({ bankHolidayCalendar: c }) => (c ? [c] : [])),
          ),
        ),
      ];
      const holidays = await bankHolidays.read(PrincipalSecurityContext.system(), {
        calendars: calendarNames,
        from,
        until,
      });
      return new Map(
        employeeIds.map((employeeId): [string, IsWorkingDay | null] => {
          const weeks = weeksByEmployee.get(employeeId) ?? [];
          return [employeeId, workingDaysOf(weeks, isBankHolidayIn(weeks, holidays))];
        }),
      );
    },
  };
}

function isBankHolidayIn(
  weeks: readonly { bankHolidayCalendar: string | null }[],
  holidays: ReadonlyMap<string, readonly { date: CalendarDate }[]>,
) {
  return (date: CalendarDate, weekIndex: number): boolean => {
    const calendar = weeks[weekIndex]?.bankHolidayCalendar;
    if (!calendar) return false;
    const days = holidays.get(calendar) ?? [];
    const year = date.slice(0, 4);
    // Every calendar has holidays each year: none means the data ends before it.
    if (!days.some((holiday) => holiday.date.startsWith(year))) {
      throw new ApplicationError("CONFLICT", `No bank holidays are known for ${year}.`);
    }
    return days.some((holiday) => holiday.date === date);
  };
}
