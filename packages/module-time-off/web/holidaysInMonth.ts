import type { WhosOutDayKind } from "./__generated__/graphql";

/** A public holiday that takes a working day off at least one person. */
export type MonthHoliday = {
  date: string;
  name: string;
  /** The full names of those it is for. */
  people: string[];
  /** Whether those are all who would work that day. */
  everyone: boolean;
};

export type PersonDays = {
  firstName: string;
  lastName: string;
  whosOut: {
    days: readonly { date: string; kind: WhosOutDayKind; bankHolidayName?: string | null }[];
  };
};

/** The public holidays in people's days, oldest first; one per date and name. */
export function holidaysInMonth(people: readonly PersonDays[]): MonthHoliday[] {
  const scheduled = new Map<string, number>();
  const holidays = new Map<string, Omit<MonthHoliday, "everyone">>();
  for (const { firstName, lastName, whosOut } of people) {
    for (const { date, kind, bankHolidayName: name } of whosOut.days) {
      if (kind !== "WORKING_DAY" && kind !== "BANK_HOLIDAY") continue;
      scheduled.set(date, (scheduled.get(date) ?? 0) + 1);
      if (!name) continue;
      const key = `${date} ${name}`;
      const others = holidays.get(key)?.people ?? [];
      holidays.set(key, { date, name, people: [...others, `${firstName} ${lastName}`] });
    }
  }
  return [...holidays.values()]
    .map((holiday) => ({
      ...holiday,
      everyone: holiday.people.length === scheduled.get(holiday.date),
    }))
    .sort((a, b) => a.date.localeCompare(b.date) || a.name.localeCompare(b.name));
}
