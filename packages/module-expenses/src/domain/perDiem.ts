import { divideHalfAway } from "@getbroccoli/sdk/money";

import { sum } from "./sum";

/** Meals a trip's host provided, which lower its day rate. */
export const PER_DIEM_MEALS = ["breakfast", "lunch", "dinner"] as const;

export type PerDiemMeal = (typeof PER_DIEM_MEALS)[number];

/** A period of the trip: 24 hours from leaving, the last one what is left. Local times "YYYY-MM-DDTHH:mm". */
export interface PerDiemPeriod {
  start: string;
  end: string;
  minutes: number;
}

/** Company or HMRC UK day rates, in pence. */
export interface UkPerDiemRates {
  fiveHourMinor: bigint;
  tenHourMinor: bigint;
  fifteenHourMinor: bigint;
  lateMinor: bigint;
}

/** HMRC's UK benchmark scale rates (EIM30240). */
export const HMRC_UK_PER_DIEM: UkPerDiemRates = {
  fiveHourMinor: 500n,
  tenHourMinor: 1000n,
  fifteenHourMinor: 2500n,
  lateMinor: 1000n,
};

/** One place's day rates abroad, in its own currency's minor units. */
export interface PlaceDayRates {
  over5hMinor: bigint;
  over10hMinor: bigint;
  fullDayMinor: bigint;
}

/** How much of a place's 24-hour rate each provided meal takes away. */
export interface MealPercents {
  breakfast: number;
  lunch: number;
  dinner: number;
}

/** The longest trip one per diem expense covers. */
export const MAX_PER_DIEM_DAYS = 31;

const MINUTE = 60_000;
const DAY_MINUTES = 24 * 60;

/** Splits a trip into 24-hour periods from leaving. Empty when return is not after leave. */
export function perDiemPeriods(leaveAt: string, returnAt: string): PerDiemPeriod[] {
  const leave = wallClock(leaveAt);
  const back = wallClock(returnAt);
  const periods: PerDiemPeriod[] = [];
  // One period past the longest trip is enough to refuse it; a half-typed year would split for ages.
  for (
    let start = leave;
    start < back && periods.length <= MAX_PER_DIEM_DAYS;
    start += DAY_MINUTES * MINUTE
  ) {
    const end = Math.min(start + DAY_MINUTES * MINUTE, back);
    periods.push({ start: localText(start), end: localText(end), minutes: (end - start) / MINUTE });
  }
  return periods;
}

/** What a period's amount is made of; a meal provided abroad takes away, so its part is negative. */
export interface PerDiemPart {
  rule: PerDiemRule;
  meal: PerDiemMeal | null;
  minor: bigint;
}

export type PerDiemRule =
  | "uk_five_hours"
  | "uk_ten_hours"
  | "uk_fifteen_hours"
  | "uk_late_supplement"
  | "uk_every_meal_provided"
  | "abroad_over_five_hours"
  | "abroad_over_ten_hours"
  | "abroad_full_day"
  | "abroad_meal_provided";

/** The part of a period's amount above HMRC's, which is taxable. */
export function taxablePart(amountMinor: bigint, hmrcMinor: bigint): bigint {
  return amountMinor > hmrcMinor ? amountMinor - hmrcMinor : 0n;
}

/** A period's amount: its parts added up, never below zero. */
export function partsMinor(parts: readonly PerDiemPart[]): bigint {
  const minor = sum(parts.map((part) => part.minor));
  return minor > 0n ? minor : 0n;
}

/**
 * 15 hours or more and still away at 8pm: the 15-hour rate. Otherwise 10 or 5 hours or more, plus
 * the late supplement when the period runs past 8pm. A period with every meal provided pays nothing.
 */
export function ukPeriodParts(
  period: PerDiemPeriod,
  meals: readonly PerDiemMeal[],
  rates: UkPerDiemRates,
): PerDiemPart[] {
  const part = (rule: PerDiemRule, minor: bigint): PerDiemPart => ({ rule, meal: null, minor });
  if (PER_DIEM_MEALS.every((meal) => meals.includes(meal))) {
    return [part("uk_every_meal_provided", 0n)];
  }
  const late = awayAtEightPm(period);
  if (period.minutes >= 15 * 60 && late) return [part("uk_fifteen_hours", rates.fifteenHourMinor)];
  const base =
    period.minutes >= 10 * 60
      ? part("uk_ten_hours", rates.tenHourMinor)
      : period.minutes >= 5 * 60
        ? part("uk_five_hours", rates.fiveHourMinor)
        : null;
  if (!base) return [];
  return late ? [base, part("uk_late_supplement", rates.lateMinor)] : [base];
}

/**
 * A full 24 hours pays the 24-hour rate, otherwise over 10 or over 5 hours. Each meal provided takes
 * its percent of the 24-hour rate, rounded half up; the amount never goes below zero.
 */
export function abroadPeriodParts(
  period: PerDiemPeriod,
  meals: readonly PerDiemMeal[],
  rates: PlaceDayRates,
  percents: MealPercents,
): PerDiemPart[] {
  const base: PerDiemPart | null =
    period.minutes >= DAY_MINUTES
      ? { rule: "abroad_full_day", meal: null, minor: rates.fullDayMinor }
      : period.minutes > 10 * 60
        ? { rule: "abroad_over_ten_hours", meal: null, minor: rates.over10hMinor }
        : period.minutes > 5 * 60
          ? { rule: "abroad_over_five_hours", meal: null, minor: rates.over5hMinor }
          : null;
  if (!base) return [];
  const off = PER_DIEM_MEALS.filter((meal) => meals.includes(meal)).map((meal): PerDiemPart => ({
    rule: "abroad_meal_provided",
    meal,
    minor: -divideHalfAway(rates.fullDayMinor * BigInt(percents[meal]), 100n),
  }));
  return [base, ...off];
}

/** Whether some 8pm falls inside the period, before it ends. */
function awayAtEightPm(period: PerDiemPeriod): boolean {
  const start = wallClock(period.start);
  const end = wallClock(period.end);
  const day = new Date(start);
  let eight = Date.UTC(day.getUTCFullYear(), day.getUTCMonth(), day.getUTCDate(), 20);
  if (eight < start) eight += DAY_MINUTES * MINUTE;
  return eight < end;
}

// shortcut: local wall-clock arithmetic ignores the hour a clock change adds or removes; upgrade if a trip over a DST night must count 23 or 25 hours.
function wallClock(text: string): number {
  return Date.parse(`${text}:00Z`);
}

function localText(ms: number): string {
  return new Date(ms).toISOString().slice(0, 16);
}
