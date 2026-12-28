import type { WhosOutDayKind } from "./__generated__/graphql";

/** A public holiday that takes a working day off at least one person. */
export type MonthHoliday = {
  date: string;
  name: string;
  people: number;
  /** Whether it is for all who would work that day. */
  everyone: boolean;
};

type Day = { date: string; kind: WhosOutDayKind; bankHolidayName?: string | null };

/** The public holidays in people's days, oldest first; one per date and name. */
export function holidaysInMonth(peoplesDays: readonly (readonly Day[])[]): MonthHoliday[] {
  const scheduled = new Map<string, number>();
  const holidays = new Map<string, Omit<MonthHoliday, "everyone">>();
  for (const { date, kind, bankHolidayName: name } of peoplesDays.flat()) {
    if (kind !== "WORKING_DAY" && kind !== "BANK_HOLIDAY") continue;
    scheduled.set(date, (scheduled.get(date) ?? 0) + 1);
    if (!name) continue;
    const key = `${date} ${name}`;
    holidays.set(key, { date, name, people: (holidays.get(key)?.people ?? 0) + 1 });
  }
  return [...holidays.values()]
    .map((holiday) => ({ ...holiday, everyone: holiday.people === scheduled.get(holiday.date) }))
    .sort((a, b) => a.date.localeCompare(b.date) || a.name.localeCompare(b.name));
}
