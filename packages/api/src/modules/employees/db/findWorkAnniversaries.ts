import { eq, sql } from "drizzle-orm";
import { z } from "zod";

import type { CalendarDate } from "@getbroccoli/sdk/dates";
import {
  afterKeyset,
  keysetOrder,
  type KeysetQuery,
  type KeysetRow,
  keysetText,
  orderByKeyset,
  type Orm,
} from "@getbroccoli/sdk/db";
import type { Employee } from "@getbroccoli/sdk/employees";
import { inRecordScope, type RecordScope } from "@getbroccoli/sdk/security";

import type { StartDayMarked } from "../domain";
import { EMPLOYEE_COLUMNS, employees } from "./employeesTable";
import { firstEmploymentOf } from "./employmentRepository";
import { employments } from "./employmentsTable";

/** A person's first day, or the day some years after it. */
export interface WorkAnniversary {
  employee: Employee;
  date: CalendarDate;
  /** Full years since the first day; 0 on the first day itself. */
  years: number;
}

/** The sort values of a work anniversary: date, first name, last name and employee id. */
export const WORK_ANNIVERSARY_SORT_VALUES = {
  DATE: z.tuple([z.iso.date(), keysetText, keysetText, z.uuid()]),
};

type SortValues = z.infer<typeof WORK_ANNIVERSARY_SORT_VALUES.DATE>;

/** Up to `limit` people in `scope` who started on one of the `marked` days, no later than its date. */
export async function findWorkAnniversaries(
  orm: Orm,
  {
    marked,
    scope,
    order,
    after,
    limit,
  }: KeysetQuery<"DATE", SortValues> & { marked: readonly StartDayMarked[]; scope: RecordScope },
): Promise<KeysetRow<WorkAnniversary, SortValues>[]> {
  const start = firstDaysOf(orm, scope);
  // The date stays ISO text, which sorts like the date; node-postgres would make it a JS Date.
  const date = sql<CalendarDate>`marked.date`;
  const firstName = sql<string>`lower(${employees.firstName})`;
  const lastName = sql<string>`lower(${employees.lastName})`;
  const descending = order.direction === "DESC";
  const columns = keysetOrder(
    [date, firstName, lastName].map((expression) => ({ expression, descending })),
    sql`${employees.id}`,
    descending,
  );
  const rows = await orm
    .select({
      employee: EMPLOYEE_COLUMNS,
      date,
      years: sql<number>`(left(marked.date, 4)::int - extract(year from ${start.startDate})::int)`,
      firstName,
      lastName,
    })
    .from(start)
    .innerJoin(employees, eq(employees.id, start.employeeId))
    .innerJoin(
      sql`unnest(
        ${sql.param(marked.map((day) => day.date))}::text[],
        ${sql.param(marked.map((day) => day.monthDay))}::text[]
      ) as marked (date, month_day)`,
      sql`marked.month_day = to_char(${start.startDate}, 'MM-DD')
        and ${start.startDate} <= marked.date::date`,
    )
    .where(after ? afterKeyset(columns, after) : undefined)
    .orderBy(...orderByKeyset(columns))
    .limit(limit);
  return rows.map(({ firstName, lastName, ...anniversary }) => ({
    node: anniversary,
    values: [anniversary.date, firstName, lastName, anniversary.employee.id],
  }));
}

/** The first day of everyone in `scope`. */
function firstDaysOf(orm: Orm, scope: RecordScope) {
  return orm
    .select({
      employeeId: sql<string>`${employees.id}`.as("starter_id"),
      startDate: sql<CalendarDate>`${firstEmploymentOf(employees.id, employments.startDate)}`.as(
        "first_start",
      ),
    })
    .from(employees)
    .where(inRecordScope(scope, employees.id))
    .as("start");
}
