import { isInRecordScope, type SecurityContext } from "@getbroccoli/sdk/security";
import type { Employee } from "@getbroccoli/sdk/employees";
import type { HistoryLine } from "@getbroccoli/sdk/records";

/**
 * A write's result as its caller may see it: the employee and their history line, or both null
 * when the caller may not read the employee. The write has happened either way.
 */
export async function readableResult(
  ctx: SecurityContext,
  employee: Employee,
  historyLine: HistoryLine | null,
): Promise<{ employee: Employee | null; historyLine: HistoryLine | null }> {
  return isInRecordScope(await ctx.recordScope("employee", "read"), employee.id)
    ? { employee, historyLine }
    : { employee: null, historyLine: null };
}
