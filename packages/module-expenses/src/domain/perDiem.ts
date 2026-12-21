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

/**
 * 15 hours or more and still away at 8pm: the 15-hour rate. Otherwise 10 or 5 hours or more, plus
 * the late supplement when the period runs past 8pm. A period with every meal provided pays nothing.
 */
export function ukPeriodMinor(
  period: PerDiemPeriod,
  meals: readonly PerDiemMeal[],
  rates: UkPerDiemRates,
): bigint {
  if (PER_DIEM_MEALS.every((meal) => meals.includes(meal))) return 0n;
  const late = awayAtEightPm(period);
  if (period.minutes >= 15 * 60 && late) return rates.fifteenHourMinor;
  const supplement = late ? rates.lateMinor : 0n;
  if (period.minutes >= 10 * 60) return rates.tenHourMinor + supplement;
  if (period.minutes >= 5 * 60) return rates.fiveHourMinor + supplement;
  return 0n;
}

/**
 * A full 24 hours pays the 24-hour rate, otherwise over 10 or over 5 hours. Each meal provided takes
 * its percent of the 24-hour rate, rounded half up; the result never goes below zero.
 */
export function abroadPeriodMinor(
  period: PerDiemPeriod,
  meals: readonly PerDiemMeal[],
  rates: PlaceDayRates,
  percents: MealPercents,
): bigint {
  const base =
    period.minutes >= DAY_MINUTES
      ? rates.fullDayMinor
      : period.minutes > 10 * 60
        ? rates.over10hMinor
        : period.minutes > 5 * 60
          ? rates.over5hMinor
          : 0n;
  if (base === 0n) return 0n;
  const percent = BigInt(meals.reduce((sum, meal) => sum + percents[meal], 0));
  const off = (rates.fullDayMinor * percent + 50n) / 100n;
  return base > off ? base - off : 0n;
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
