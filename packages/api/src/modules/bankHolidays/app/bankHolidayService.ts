import { type BankHolidays, parseBankHolidayCalendar } from "@getbroccoli/sdk/bankHolidays";

import { parsePeriodDate } from "../domain";
import type { BankHolidaySource } from "./bankHolidaySource";

export function createBankHolidayService({
  bankHolidaySource,
}: {
  bankHolidaySource: BankHolidaySource;
}): BankHolidays {
  return {
    async read(ctx, input) {
      if (!ctx.user) {
        ctx.requireSystem();
      }
      const calendars = input.calendars.map((calendar) => parseBankHolidayCalendar(calendar));
      const from = parsePeriodDate("from", input.from);
      const until = parsePeriodDate("until", input.until);
      return await bankHolidaySource.getCalendars(calendars, from, until);
    },
  };
}
