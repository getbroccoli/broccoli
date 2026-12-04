import { sql } from "drizzle-orm";
import type { CustomFieldValues } from "@broccoli/sdk/customFields";
import { ormOf, type Orm, type Tx } from "@broccoli/sdk/db";

import { employees } from "./employeesTable";

/** Employees' custom field values, which only custom fields read; employee reads leave them out. */
export interface EmployeeFieldValuesRepository {
  /** The values of the employees among these ids that exist, by id. */
  find(ids: readonly string[]): Promise<Map<string, CustomFieldValues>>;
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
  };
}
