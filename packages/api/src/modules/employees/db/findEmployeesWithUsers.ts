import { isNotNull } from "drizzle-orm";
import { ormOf, type Tx } from "@getbroccoli/sdk/db";
import type { Employee } from "@getbroccoli/sdk/employees";

import { EMPLOYEE_COLUMNS, employees } from "./employeesTable";

/** Every employee who can sign in. */
export async function findEmployeesWithUsers(tx: Tx): Promise<(Employee & { userId: string })[]> {
  const found = await ormOf(tx)
    .select(EMPLOYEE_COLUMNS)
    .from(employees)
    .where(isNotNull(employees.userId));
  return found.flatMap((employee) =>
    employee.userId === null ? [] : [{ ...employee, userId: employee.userId }],
  );
}
