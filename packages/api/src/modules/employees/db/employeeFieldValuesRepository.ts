import { and, between, sql } from "drizzle-orm";
import type { CustomFieldValues } from "@getbroccoli/sdk/customFields";
import type { CalendarDate } from "@getbroccoli/sdk/dates";
import { anyOf, ormOf, type Orm, type Tx } from "@getbroccoli/sdk/db";

import { employees } from "./employeesTable";

/** Employees' custom field values, which only custom fields read; employee reads leave them out. */
export interface EmployeeFieldValuesRepository {
  /** The values of the employees among these ids that exist, by id. */
  find(ids: readonly string[]): Promise<Map<string, CustomFieldValues>>;
  /**
   * The employees whose date field falls between these days, inclusive: id → date; given `ids`,
   * only those.
   */
  findDatesBetween(
    fieldId: string,
    days: { from: CalendarDate; until: CalendarDate; ids?: readonly string[] },
  ): Promise<Map<string, CalendarDate>>;
}

export function employeeFieldValuesRepository(db: Orm | Tx): EmployeeFieldValuesRepository {
  return {
    find: async (ids) => {
      const rows = await ormOf(db)
        .select({ id: employees.id, fields: employees.fields })
        .from(employees)
        .where(sql`${employees.id} = any(${sql.param([...ids])}::uuid[])`);
      return new Map(rows.map(({ id, fields }) => [id, fields]));
    },
    findDatesBetween: async (fieldId, { from, until, ids }) => {
      // A stored date is "YYYY-MM-DD", so text order is day order.
      const day = sql<CalendarDate>`${employees.fields} ->> ${fieldId}`;
      const rows = await ormOf(db)
        .select({ id: employees.id, day })
        .from(employees)
        .where(and(between(day, from, until), ids && anyOf(employees.id, ids)));
      return new Map(rows.map(({ id, day }) => [id, day]));
    },
  };
}
