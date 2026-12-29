import type { StandardLeavePolicyKey, TimeOffStepQuery } from "../__generated__/graphql";
import type { StandardWorkingWeek } from "../__generated__/schema";

/** What "Use these defaults" and a fresh company start from: England and Wales. */
export const DEFAULT_CALENDAR = "GB-ENG";

/** Each standard week with how many days, from Monday, it works. */
export const WEEKS = [
  { week: "MONDAY_TO_FRIDAY_7_5_HOURS", days: 5 },
  { week: "MONDAY_TO_FRIDAY_8_HOURS", days: 5 },
  { week: "MONDAY_TO_FRIDAY_7_HOURS", days: 5 },
  { week: "MONDAY_TO_THURSDAY_8_HOURS", days: 4 },
] as const satisfies readonly { week: StandardWorkingWeek; days: number }[];

/** What "Use these defaults" and a fresh company start from: the first week, full time on five days. */
export const DEFAULT_WEEK = WEEKS[0].week;

/** What "Use these defaults" and a fresh company start from: the first policy, the most common one. */
export const DEFAULT_ANNUAL_LEAVE_POLICY_KEY =
  "UK_20_DAYS_PLUS_BANK_HOLIDAYS" satisfies StandardLeavePolicyKey;

export type Policy = TimeOffStepQuery["timeOffSetup"]["annualLeavePolicies"][number];
