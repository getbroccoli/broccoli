import { type CalendarDate, addDays } from "@getbroccoli/sdk/dates";

/**
 * One thing that must hold about a value the run started with: a field of its event or start form.
 * It holds one of `in`, none of `notIn`, or a date fewer than `withinDays` days after the start day.
 */
export type ValueClause = { field: string } & (
  { in: (string | null)[] } | { notIn: (string | null)[] } | { withinDays: number }
);

/** A clause that needs no day to compare with, as a trigger's filter. */
export type ListClause = Exclude<ValueClause, { withinDays: number }>;

/** Whether every clause holds for these values; a missing value is null. */
export function everyClauseHolds(
  clauses: readonly ValueClause[],
  payload: unknown,
  startDay: CalendarDate,
): boolean {
  const values = (payload ?? {}) as Record<string, unknown>;
  return clauses.every((clause) => clauseHolds(clause, values[clause.field] ?? null, startDay));
}

/** Whether a listed value matches: one of `in`, or none of `notIn`. */
export function listClauseHolds(clause: ListClause, values: readonly unknown[]): boolean {
  return "in" in clause
    ? values.some((value) => clause.in.includes(value as string | null))
    : !values.some((value) => clause.notIn.includes(value as string | null));
}

function clauseHolds(clause: ValueClause, value: unknown, startDay: CalendarDate): boolean {
  if (!("withinDays" in clause)) return listClauseHolds(clause, [value]);
  return typeof value === "string" && value < addDays(startDay, clause.withinDays);
}
