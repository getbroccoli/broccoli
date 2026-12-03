import { invalidInput } from "../applicationError";

/** Whose bank holidays apply: one nation's, as GOV.UK publishes them. */
export const BANK_HOLIDAY_CALENDARS = [
  "england_and_wales",
  "scotland",
  "northern_ireland",
] as const;
export type BankHolidayCalendar = (typeof BANK_HOLIDAY_CALENDARS)[number];

/** A calendar sent as `bankHolidayCalendar`; refuses one that is not known. */
export function parseBankHolidayCalendar(
  value: string,
  field = "bankHolidayCalendar",
): BankHolidayCalendar {
  const calendar = BANK_HOLIDAY_CALENDARS.find((known) => known === value);
  if (!calendar) {
    throw invalidInput([{ field, code: "invalid" }]);
  }
  return calendar;
}
