import type { CalendarDate } from "@getbroccoli/sdk/dates";

/** One employment's days, both ends included; null for an unknown start or an open end. */
export interface EmploymentPeriod {
  startDate: CalendarDate | null;
  endDate: CalendarDate | null;
}

/** The dates a person's profile shows for their employments, oldest first: the first start and the latest end. */
export function employmentDatesOf(periods: readonly EmploymentPeriod[]): EmploymentPeriod {
  return {
    startDate: periods[0]?.startDate ?? null,
    endDate: periods.at(-1)?.endDate ?? null,
  };
}

/** Whether the person with these employments had left before `date`. */
export function hasLeftBefore(
  date: CalendarDate,
  periods: readonly EmploymentPeriod[] = [],
): boolean {
  const { endDate } = employmentDatesOf(periods);
  return endDate !== null && endDate < date;
}
