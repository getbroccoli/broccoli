import { eq, ilike, inArray, or, type SQL, sql } from "drizzle-orm";
import {
  containsPattern,
  type KeysetQuery,
  type Orm,
  type OrmTransaction,
} from "@getbroccoli/sdk/db";
import type { RecordScope } from "@getbroccoli/sdk/security";

import { userPermissionProfiles } from "../../../core/security";
import type { EmployeeOrderField } from "../domain";
import type { EmployeeCustomQuery } from "./employeeCustomFieldQuery";
import { employees } from "./employeesTable";

export interface EmployeePageQuery
  extends KeysetQuery<EmployeeOrderField, unknown[]>, Partial<EmployeeCustomQuery> {
  /** Trimmed and non-blank, or null for no filter. */
  search: string | null;
  /** The department whose people to list; null matches nobody, for a filter id that is no uuid; absent lists everyone. */
  departmentId?: string | null;
  /** The profile whose holders to list; absent lists everyone, a key nobody holds lists nobody. */
  permissionProfile?: string | null;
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

/** The condition a permission profile filter adds: people whose user holds it; absent filters nothing, null matches nobody. */
export function employeePermissionProfileCondition(
  db: Orm | OrmTransaction,
  profile: string | null | undefined,
): SQL[] {
  if (profile === undefined) return [];
  if (profile === null) return [sql`false`];
  return [
    inArray(
      employees.userId,
      db
        .select({ userId: userPermissionProfiles.userId })
        .from(userPermissionProfiles)
        .where(eq(userPermissionProfiles.profile, profile)),
    ),
  ];
}
