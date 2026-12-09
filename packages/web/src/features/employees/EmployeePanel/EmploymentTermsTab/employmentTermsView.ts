import { addDays } from "@getbroccoli/web-sdk/format";
import { type WeekMinutes, weekSummary } from "@getbroccoli/web-sdk/terms";

import type { BankHolidayCalendar } from "@/__generated__/graphql";
import { calendarName } from "@/features/termsDisplay";
import { t } from "@/i18n";

/** One stretch of a person on one set of terms, as the panel reads it. */
export type TermsPeriod = {
  termsId: string;
  termsName: string;
  startDate?: string | null;
  endDate?: string | null;
};

/**
 * A person's terms around `today`: the ones covering it (null when none do, such as before they
 * start), the planned ones oldest first and the earlier ones newest first.
 */
export function termsPeriodsOn<P extends TermsPeriod>(
  periods: readonly P[],
  today: string,
): { current: P | null; planned: P[]; earlier: P[] } {
  const byStart = periods.toSorted((a, b) => (a.startDate ?? "").localeCompare(b.startDate ?? ""));
  return {
    current: byStart.find((period) => covers(period, today)) ?? null,
    planned: byStart.filter(({ startDate }) => startDate != null && startDate > today),
    earlier: byStart.filter(({ endDate }) => endDate != null && endDate < today).reverse(),
  };
}

/**
 * The dates after `today` on which the person's terms end with none starting that day: their moves
 * to no terms, oldest first.
 */
export function plannedNoTerms(periods: readonly TermsPeriod[], today: string): string[] {
  const starts = new Set(periods.map(({ startDate }) => startDate));
  return periods
    .flatMap(({ endDate }) => (endDate ? [addDays(endDate, 1)] : []))
    .filter((date) => date > today && !starts.has(date))
    .toSorted();
}

function covers({ startDate, endDate }: TermsPeriod, date: string): boolean {
  return (startDate ?? "") <= date && (endDate == null || endDate >= date);
}

/** A week as its row reads it: "Mon–Fri, 7.5 hours", then its bank holidays. */
export function describeWeek({
  week,
}: {
  week: WeekMinutes & { bankHolidayCalendar: BankHolidayCalendar };
}) {
  return {
    text: weekSummary(week),
    detail: t("people.panel.terms.bankHolidays", {
      calendar: calendarName(week.bankHolidayCalendar),
    }),
  };
}
