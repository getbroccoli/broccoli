import { findHolidayCalendar } from "@getbroccoli/holidays";
import { invalidInput } from "@getbroccoli/sdk";
import { type BankHolidayCalendar, parseBankHolidayCalendar } from "@getbroccoli/sdk/bankHolidays";

/** A calendar sent in `field`; refuses one whose dates Broccoli does not have. */
export function parseHolidayCalendar(
  value: string,
  field = "bankHolidayCalendar",
): BankHolidayCalendar {
  const code = parseBankHolidayCalendar(value, field);
  if (!findHolidayCalendar(code)) {
    throw invalidInput([{ field, code: "invalid" }]);
  }
  return code;
}

/** A calendar people can pick, such as "Scotland", "France" or "Germany – Bavaria". */
export function holidayCalendarName(code: BankHolidayCalendar): string {
  const { country, calendar } = findHolidayCalendar(code)!;
  if (!calendar.name) {
    return country.name;
  }
  return country.code === "GB" ? calendar.name : `${country.name} – ${calendar.name}`;
}
