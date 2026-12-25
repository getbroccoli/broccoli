import { invalidInput } from "../applicationError";

import { type BankHolidayCalendar, parseBankHolidayCalendar } from "../bankHolidays";
import { parseLocationName } from "./locationName";
import { parseStandardWorkingWeek, type StandardWorkingWeek } from "./standardWorkingWeek";

/** One entry per holiday calendar's terms, the default one's among them, and whose terms each location's people get. */
export interface TermsSetup {
  terms: readonly { bankHolidayCalendar: BankHolidayCalendar; workingWeek: StandardWorkingWeek }[];
  locationTerms: readonly { locationName: string; bankHolidayCalendar: BankHolidayCalendar }[];
  /** The calendar of the default terms, which people without a location start on. */
  defaultBankHolidayCalendar: BankHolidayCalendar;
}

/** Each calendar's terms, as sent: whose holidays apply and the standard working week. */
export interface TermsSetupInput {
  terms: readonly { bankHolidayCalendar: string; workingWeek: string }[];
  locationTerms: readonly { locationName: string; bankHolidayCalendar: string }[];
  /** England and Wales when left out. */
  defaultBankHolidayCalendar?: string;
}

/**
 * The owner's terms as sent, refused unless each calendar is a code, each week is known, the default
 * calendar (England and Wales unless sent) is among them, each once, and every location gets one of them.
 */
export function parseTermsSetup(input: TermsSetupInput): TermsSetup {
  const terms = input.terms.map(({ bankHolidayCalendar, workingWeek }) => ({
    bankHolidayCalendar: parseBankHolidayCalendar(bankHolidayCalendar),
    workingWeek: parseStandardWorkingWeek(workingWeek),
  }));
  const calendars = terms.map(({ bankHolidayCalendar }) => bankHolidayCalendar);
  const defaultBankHolidayCalendar = parseBankHolidayCalendar(
    input.defaultBankHolidayCalendar ?? "GB-ENG",
    "defaultBankHolidayCalendar",
  );
  if (!calendars.includes(defaultBankHolidayCalendar)) {
    throw invalidInput([{ field: "terms", code: "required" }]);
  }
  if (new Set(calendars).size !== calendars.length) {
    throw invalidInput([{ field: "terms", code: "duplicate" }]);
  }
  const locationTerms = input.locationTerms.map(({ locationName, bankHolidayCalendar }) => ({
    locationName: parseLocationName(locationName),
    bankHolidayCalendar: parseBankHolidayCalendar(bankHolidayCalendar),
  }));
  if (locationTerms.some(({ bankHolidayCalendar }) => !calendars.includes(bankHolidayCalendar))) {
    throw invalidInput([{ field: "locationTerms", code: "invalid" }]);
  }
  return { terms, locationTerms, defaultBankHolidayCalendar };
}
