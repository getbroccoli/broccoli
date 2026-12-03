import { isInRecordScope, type SecurityContext } from "@broccoli/sdk/security";
import type { Employee } from "@broccoli/sdk/employees";

import type { HistoryLine } from "../../../core/records";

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
