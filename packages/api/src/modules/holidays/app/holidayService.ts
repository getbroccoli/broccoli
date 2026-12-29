import {
  type Holiday,
  type HolidayCountry,
  listHolidayCountries,
  readHolidays,
} from "@getbroccoli/holidays";
import type { BankHolidays } from "@getbroccoli/sdk/bankHolidays";
import type { CalendarDate } from "@getbroccoli/sdk/dates";
import { parseDateField } from "@getbroccoli/sdk/employees";
import type { SecurityContext } from "@getbroccoli/sdk/security";

import { parseHolidayCalendar } from "../domain";

/** The public holidays of every country and region, for the page about them and for other modules. */
export interface HolidayService extends BankHolidays {
  /** Every country by name with the calendars to pick from. Anyone signed in, or the setup session. */
  listCountries: (ctx: SecurityContext) => HolidayCountry[];
  /** One calendar's holidays in `year`, oldest first; none when that year's dates are not known. */
  readYear: (ctx: SecurityContext, input: { calendar: string; year: number }) => Holiday[];
}

export function createHolidayService(): HolidayService {
  return {
    listCountries(ctx) {
      requireHolidaysRead(ctx);
      return [...listHolidayCountries()];
    },
    readYear(ctx, { calendar, year }) {
      requireHolidaysRead(ctx);
      return readHolidays(
        parseHolidayCalendar(calendar, "calendar"),
        `${year}-01-01`,
        `${year}-12-31`,
      );
    },
    read: (ctx, input) =>
      new Promise((resolve) => {
        resolve(readByCalendar(ctx, input));
      }),
  };
}

function requireHolidaysRead(ctx: SecurityContext): void {
  if (!ctx.user) {
    ctx.requireSetupAccess("MANAGE_WORKSPACE");
  }
}

function readByCalendar(
  ctx: SecurityContext,
  input: Parameters<BankHolidays["read"]>[1],
): Awaited<ReturnType<BankHolidays["read"]>> {
  if (!ctx.user) {
    ctx.requireSystem();
  }
  const from = parseDateField("from", input.from);
  const until = parseDateField("until", input.until);
  return new Map(
    input.calendars.map((asked) => {
      const days = readHolidays(parseHolidayCalendar(asked), from, until);
      return [asked, days.map(({ date, name }) => ({ date: date as CalendarDate, name }))];
    }),
  );
}
