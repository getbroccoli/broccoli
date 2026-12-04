import { and, between, inArray, sql } from "drizzle-orm";
import type { CustomFieldValues } from "@broccoli/sdk/customFields";
import type { CalendarDate } from "@broccoli/sdk/dates";
import { ormOf, type Orm, type Tx } from "@broccoli/sdk/db";

import { employees } from "./employeesTable";

/** Employees' custom field values, which only custom fields read; employee reads leave them out. */
export interface EmployeeFieldValuesRepository {
  /** The values of the employees among these ids that exist, by id. */
  find(ids: readonly string[]): Promise<Map<string, CustomFieldValues>>;
  /**
   * The employees whose date field falls between these days, inclusive: id → date. Given `ids`,
   * only those, their rows held against changes until the transaction ends.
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
      const query = ormOf(db).select({ id: employees.id, day }).from(employees);
      const rows = ids
        ? await query
            .where(and(between(day, from, until), inArray(employees.id, [...ids])))
            .for("share")
        : await query.where(between(day, from, until));
      return new Map(rows.map(({ id, day }) => [id, day]));
    },
  };
}
