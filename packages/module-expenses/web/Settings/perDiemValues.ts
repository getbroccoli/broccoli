import { parseMoneyAmount } from "@getbroccoli/web-sdk/format";

import type { PerDiemSettingsInput, PerDiemSettingsQuery } from "../__generated__/graphql";

type Settings = PerDiemSettingsQuery["perDiemSettings"];

/** HMRC's UK benchmark day rates in pence, which the server seeds and never sends back. */
export const HMRC_UK_MINOR = {
  ukFiveHour: "500",
  ukTenHour: "1000",
  ukFifteenHour: "2500",
  ukLate: "1000",
} as const;

/** Minor units as digits for a typed amount, such as "25.00" in GBP to "2500"; null unless it is 0 or more. */
export function typedMinor(text: string, currency: string): string | null {
  const money = parseMoneyAmount(text.trim(), currency);
  return money && !money.minor.startsWith("-") ? money.minor : null;
}

/** A typed whole percent from 0 to 100, or null. */
export function typedPercent(text: string): number | null {
  const trimmed = text.trim();
  if (!/^\d{1,3}$/.test(trimmed)) return null;
  const percent = Number(trimmed);
  return percent <= 100 ? percent : null;
}

/** The settings as saved now, as an input; each card overrides the fields it edits. */
export function perDiemSettingsInput(settings: Settings): PerDiemSettingsInput {
  return {
    ukFiveHourMinor: settings.ukFiveHour.minor,
    ukTenHourMinor: settings.ukTenHour.minor,
    ukFifteenHourMinor: settings.ukFifteenHour.minor,
    ukLateMinor: settings.ukLate.minor,
    breakfastPercent: settings.breakfastPercent,
    lunchPercent: settings.lunchPercent,
    dinnerPercent: settings.dinnerPercent,
  };
}
