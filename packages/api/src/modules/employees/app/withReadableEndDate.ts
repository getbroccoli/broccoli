import { todayInUtc } from "@getbroccoli/sdk/dates";
import type { Orm } from "@getbroccoli/sdk/db";
import { isWritableField, type SecurityContext } from "@getbroccoli/sdk/security";

import { employmentRepository } from "../db";

/**
 * The people among `employeeIds` whose end date the caller may see: the caller, everyone who
 * reports up to them, and anyone whose end date they may change. Nobody else learns here that
 * someone is leaving.
 */
export async function withReadableEndDate(
  ctx: SecurityContext,
  orm: Orm,
  employeeIds: readonly string[],
): Promise<Set<string>> {
  const callerId = ctx.user?.employeeId;
  const [access, reports] = await Promise.all([
    ctx.recordAccess("employee", employeeIds),
    callerId ? employmentRepository(orm).findReportsBelow(callerId, todayInUtc()) : [],
  ]);
  const inLine = new Set([callerId, ...reports.map(({ id }) => id)]);
  return new Set(
    employeeIds.filter(
      (id) => inLine.has(id) || isWritableField(access.get(id)?.writableFields ?? [], "endDate"),
    ),
  );
}
