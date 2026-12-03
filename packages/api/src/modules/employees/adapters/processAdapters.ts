import { ApplicationError } from "@broccoli/sdk";
import { addDays, type CalendarDate } from "@broccoli/sdk/dates";
import { PrincipalSecurityContext } from "@broccoli/sdk/security";
import { type Employees, sortByName } from "@broccoli/sdk/employees";

import {
  type IsWorkingDay,
  MAX_SEARCH_DAYS,
  type PeoplePort,
  type WorkingCalendarsPort,
  workingDaysOf,
} from "../../../core/processes";
import type { BankHolidayService } from "../../bankHolidays";
import { employeeDirectory } from "../app";
import { employmentRepository } from "../db";

/** Processes read people through this: whom a run is about, their managers and the owner. */
export function createPeopleAdapter({ employees }: { employees: Employees }): PeoplePort {
  return {
    async readPeople(tx, employeeIds) {
      const found = sortByName((await employees.trusted(tx).read(employeeIds)).values());
      const startDates = await employmentRepository(tx).findStartDates(found.map(({ id }) => id));
      return new Map(
        found.map(({ id, firstName }) => [
          id,
          { id, firstName, startDate: startDates.get(id) ?? null },
        ]),
      );
    },
    readManagersOn: (tx, { employeeIds, date }) =>
      employmentRepository(tx).findManagerIds(employeeIds, date),
    readOwner: (tx) => employeeDirectory(tx).ownersEmployeeId(),
  };
}

/** Processes count business days through this: people's working weeks and bank holidays. */
export function createWorkingCalendarsAdapter({
  employees,
  bankHolidays,
}: {
  employees: Employees;
  bankHolidays: BankHolidayService;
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
      const holidays = await bankHolidays.readBankHolidays(PrincipalSecurityContext.system(), {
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
    // Every UK calendar has bank holidays each year: none means the data ends before it.
    if (!days.some((holiday) => holiday.date.startsWith(year))) {
      throw new ApplicationError("CONFLICT", `No bank holidays are known for ${year}.`);
    }
    return days.some((holiday) => holiday.date === date);
  };
}
