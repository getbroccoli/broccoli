import { and, eq, ilike, inArray, or, type SQL, sql } from "drizzle-orm";
import {
  containsPattern,
  type KeysetQuery,
  type Orm,
  type OrmTransaction,
} from "@getbroccoli/sdk/db";
import { todayInUtc } from "@getbroccoli/sdk/dates";
import { type FieldKind, type RecordCondition, recordConditionSql } from "@getbroccoli/sdk/records";
import { inRecordScope, type RecordScope } from "@getbroccoli/sdk/security";

import type { CustomField } from "../../../core/customFields";

import { userPermissionProfiles } from "../../../core/security";
import type { EmployeeOrderField } from "../domain";
import { customFieldCondition } from "./employeeCustomFieldQuery";
import { employees } from "./employeesTable";
import { employmentHeldOn, firstEmploymentOf } from "./employmentRepository";
import { employments } from "./employmentsTable";

export type EmployeeCondition = RecordCondition & { kind: FieldKind };

export interface EmployeePageQuery extends KeysetQuery<EmployeeOrderField, unknown[]> {
  /** Trimmed and non-blank, or null for no filter. */
  search: string | null;
  conditions?: readonly EmployeeCondition[];
  sortField?: CustomField | null;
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

/** A checked field condition, with a manager outside the caller's scope counted as empty. */
export function employeeFieldCondition(
  db: Orm,
  condition: EmployeeCondition,
  scope: RecordScope,
): SQL | undefined {
  const expression = employeeFieldExpression(db, condition.field, scope);
  return expression
    ? recordConditionSql(expression, condition.kind, condition)
    : customFieldCondition(condition.kind, condition);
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

function employeeFieldExpression(db: Orm, field: string, scope: RecordScope): SQL | undefined {
  switch (field) {
    case "department":
      return sql`${employees.departmentId}`;
    case "location":
      return sql`${employees.locationId}`;
    case "jobTitle":
      return sql`${employees.jobTitle}`;
    case "startDate":
      return sql`${firstEmploymentOf(employees.id, employments.startDate)}`;
    case "manager": {
      const manager = db
        .select({ id: employments.directManagerId })
        .from(employments)
        .where(
          and(
            eq(employments.employeeId, employees.id),
            employmentHeldOn(todayInUtc()),
            inRecordScope(scope, employments.directManagerId),
          ),
        );
      return sql`${manager}`;
    }
  }
}

/** The filters of a page query, without its order and position. */
export type EmployeeFilterQuery = Pick<
  EmployeePageQuery,
  "search" | "conditions" | "permissionProfile" | "scope"
>;

/** How many filtered employees a department holds; `departmentId` null for those in none. */
export interface DepartmentCount {
  departmentId: string | null;
  count: number;
}

/** The conditions an employee a page query's filters keep meets. */
export function employeeFilterConditions(
  db: Orm | OrmTransaction,
  { search, permissionProfile, scope, conditions = [] }: EmployeeFilterQuery,
): (SQL | undefined)[] {
  return [
    inRecordScope(scope, employees.id),
    search ? employeeSearchCondition(search) : undefined,
    ...employeePermissionProfileCondition(db, permissionProfile),
    ...conditions.map((condition) => employeeFieldCondition(db, condition, scope)),
  ];
}
