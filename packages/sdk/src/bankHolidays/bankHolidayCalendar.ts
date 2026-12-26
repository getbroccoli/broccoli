import { invalidInput } from "../applicationError";

/**
 * Whose public holidays apply, by code: a country, such as `FR`, or one of its regions, such as
 * `DE-BY`. The UK has one for each nation: `GB-ENG` (with Wales), `GB-SCT` and `GB-NIR`.
 */
export type BankHolidayCalendar = string;

/** A calendar sent in `field`, by code or by its earlier name; refuses what is neither. */
export function parseBankHolidayCalendar(
  value: string,
  field = "bankHolidayCalendar",
): BankHolidayCalendar {
  const code = EARLIER_NAMES.get(value.toLowerCase()) ?? value;
  if (!CODE.test(code)) {
    throw invalidInput([{ field, code: "invalid" }]);
  }
  return code;
}

/** Modules and saved setup choices may still name the UK nations this way. */
const EARLIER_NAMES: ReadonlyMap<string, BankHolidayCalendar> = new Map([
  ["england_and_wales", "GB-ENG"],
  ["scotland", "GB-SCT"],
  ["northern_ireland", "GB-NIR"],
]);

const CODE = /^[A-Z]{2}(-[A-Z0-9]+)*$/;
