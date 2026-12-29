import type { TurnOnTimeOffInput } from "../__generated__/schema";
import { DEFAULT_ANNUAL_LEAVE_POLICY_KEY, DEFAULT_CALENDAR, DEFAULT_WEEK } from "./timeOffOptions";

/**
 * What setup sends for a fresh company, whose "Company defaults" page never comes up: the same
 * choice "Use these defaults" sends for a staff file without locations.
 */
export function defaultTimeOffChoice(): TurnOnTimeOffInput {
  return {
    terms: [
      {
        bankHolidayCalendar: DEFAULT_CALENDAR,
        workingWeek: DEFAULT_WEEK,
        annualLeavePolicyKey: DEFAULT_ANNUAL_LEAVE_POLICY_KEY,
      },
    ],
    locationTerms: [],
    defaultBankHolidayCalendar: DEFAULT_CALENDAR,
  };
}
