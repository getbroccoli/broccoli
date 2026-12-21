import type { ExpensePartsFragment, PerDiemInput, PerDiemMeal } from "../__generated__/graphql";
import type { Money } from "../expenseText";
import type { PerDiemPart } from "./perDiemText";

/** A per diem trip as its form holds it. Times are `datetime-local` values; no place means the UK. */
export type PerDiemValues = {
  description: string;
  leaveAt: string;
  returnAt: string;
  placeId: string | null;
  meals: readonly PerDiemMeal[];
  /** Each period's place and meals, in order; a period past the end takes the trip's. */
  days: readonly PerDiemDay[];
};

export type PerDiemDay = { placeId: string | null; meals: readonly PerDiemMeal[] };

/** Breakfast, lunch and dinner, in the order the form shows them. */
export const PER_DIEM_MEALS: readonly PerDiemMeal[] = ["BREAKFAST", "LUNCH", "DINNER"];

export const NEW_PER_DIEM: PerDiemValues = {
  description: "",
  leaveAt: "",
  returnAt: "",
  placeId: null,
  meals: [],
  days: [],
};

/** The saved trip's values, for its form, with each saved line's place and meals. */
export function perDiemValuesOf(
  expense: Pick<ExpensePartsFragment, "description"> & {
    perDiem: NonNullable<ExpensePartsFragment["perDiem"]>;
    lines: readonly Pick<ExpensePartsFragment["lines"][number], "perDiemPlaceId" | "meals">[];
  },
): PerDiemValues {
  return {
    description: expense.description ?? "",
    leaveAt: expense.perDiem.leaveAt,
    returnAt: expense.perDiem.returnAt,
    placeId: expense.perDiem.placeId ?? null,
    meals: expense.perDiem.meals,
    days: expense.lines.map((line) => ({
      placeId: line.perDiemPlaceId ?? null,
      meals: line.meals ?? [],
    })),
  };
}

/** The meals with one ticked or unticked, kept in breakfast, lunch, dinner order. */
export function withMeal(
  meals: readonly PerDiemMeal[],
  meal: PerDiemMeal,
  provided: boolean,
): PerDiemMeal[] {
  return PER_DIEM_MEALS.filter((each) => (each === meal ? provided : meals.includes(each)));
}

/** What the server takes for the trip, or null until both times are in. */
export function perDiemInput(values: PerDiemValues): PerDiemInput | null {
  if (values.leaveAt === "" || values.returnAt === "") return null;
  const days = perDiemDays(values);
  const asTrip = days.every(
    (day) => day.placeId === values.placeId && sameMeals(day.meals, values.meals),
  );
  return {
    description: values.description.trim() || null,
    leaveAt: values.leaveAt,
    returnAt: values.returnAt,
    placeId: values.placeId,
    meals: [...values.meals],
    ...(asTrip
      ? {}
      : { days: days.map((day) => ({ placeId: day.placeId, meals: [...day.meals] })) }),
  };
}

/** The trip with its destination or meals changed, carried to each period that still had the trip's. */
export function withTripChange(
  values: PerDiemValues,
  change: Pick<PerDiemDay, "placeId"> | Pick<PerDiemDay, "meals">,
): PerDiemValues {
  const days = values.days.map((day) => ({
    placeId: "placeId" in change && day.placeId === values.placeId ? change.placeId : day.placeId,
    meals: "meals" in change && sameMeals(day.meals, values.meals) ? change.meals : day.meals,
  }));
  return { ...values, ...change, days };
}

/** Each period's place and meals: its own when set, else the trip's. */
export function perDiemDays(values: PerDiemValues): PerDiemDay[] {
  return perDiemRows(values, []).map(({ day }) => day);
}

/** One period of the trip with its place and meals, and what it pays once priced. */
export type PerDiemRow = {
  start: string;
  end: string;
  day: PerDiemDay;
  line: PerDiemLine | undefined;
};

/** A priced period; `parts` come only with a live quote, not on saved lines. */
export type PerDiemLine = {
  amount: Money;
  taxable: Money;
  original?: Money | null;
  parts?: readonly PerDiemPart[];
};

/** Every period of the trip, from the form's own values; `lines` fill in the amounts in order. */
export function perDiemRows(values: PerDiemValues, lines: readonly PerDiemLine[]): PerDiemRow[] {
  const trip = { placeId: values.placeId, meals: values.meals };
  return perDiemPeriods(values.leaveAt, values.returnAt).map((period, index) => ({
    ...period,
    day: values.days[index] ?? trip,
    line: lines[index],
  }));
}

// shortcut: repeats the server's 24-hour split (domain/perDiem.ts) for labels and per-period rows; move it to a shared package when a second client needs it.
/** The trip's 24-hour periods from leaving, the last one what is left; none until Return is after Leave. */
export function perDiemPeriods(
  leaveAt: string,
  returnAt: string,
): { start: string; end: string }[] {
  const leave = Date.parse(`${leaveAt}Z`);
  const back = Date.parse(`${returnAt}Z`);
  const periods: { start: string; end: string }[] = [];
  for (let start = leave; start < back && periods.length <= MAX_DAYS; start += DAY_MS) {
    periods.push({ start: localText(start), end: localText(Math.min(start + DAY_MS, back)) });
  }
  return periods;
}

const DAY_MS = 24 * 60 * 60 * 1000;
/** The server refuses a longer trip, so splitting a mistyped year stops one period past it. */
const MAX_DAYS = 31;

function localText(ms: number): string {
  return new Date(ms).toISOString().slice(0, 16);
}

function sameMeals(a: readonly PerDiemMeal[], b: readonly PerDiemMeal[]): boolean {
  return a.length === b.length && a.every((meal) => b.includes(meal));
}
