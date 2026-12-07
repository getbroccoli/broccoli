import { eq, ilike, or, type SQL, sql } from "drizzle-orm";
import { containsPattern, type KeysetQuery } from "@broccoli/sdk/db";
import type { RecordScope } from "@broccoli/sdk/security";

import type { EmployeeOrderField } from "../domain";
import type { EmployeeCustomQuery } from "./employeeCustomFieldQuery";
import { employees } from "./employeesTable";

export interface EmployeePageQuery
  extends KeysetQuery<EmployeeOrderField, unknown[]>, Partial<EmployeeCustomQuery> {
  /** Trimmed and non-blank, or null for no filter. */
  search: string | null;
  /** The department whose people to list; null matches nobody, for a filter id that is no uuid; absent lists everyone. */
  departmentId?: string | null;
  /** The employees the caller may read; `inRecordScope` refuses "none". */
  scope: RecordScope;
}

/** The condition a search adds: the full name or the email contains it, ignoring case. */
export function employeeSearchCondition(search: string): SQL {
  const pattern = containsPattern(search);
  return or(
    ilike(sql`${employees.firstName} || ' ' || ${employees.lastName}`, pattern),
    ilike(employees.email, pattern),
  )!;
}

/** The condition a department filter adds; absent filters nothing, null matches nobody. */
export function employeeDepartmentCondition(departmentId: string | null | undefined): SQL[] {
  if (departmentId === undefined) return [];
  return [departmentId === null ? sql`false` : eq(employees.departmentId, departmentId)];
}
