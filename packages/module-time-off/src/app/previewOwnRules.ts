import { parseUuid } from "@getbroccoli/sdk";
import type { Transact } from "@getbroccoli/sdk/db";
import type { SecurityContext } from "@getbroccoli/sdk/security";
import { employeeNotFound, parseDateField } from "@getbroccoli/sdk/employees";

import { timeOffPolicyRepository } from "../db";
import {
  type Applied,
  changeOwnRules,
  type ChangeStart,
  type OwnRulesChangeDependencies,
  type OwnRulesInput,
} from "./changeOwnRules";
import { calculateLeaveYears, type LeaveYearBalance } from "./readLeaveYears";
import { rolledBack } from "./rolledBack";

/** A person's balances of one type around a change of their own rules. */
export interface OwnRulesPreview {
  before: LeaveYearBalance[];
  after: LeaveYearBalance[];
}

/** Makes an own-rules change, reads the balances around it and rolls it back. */
export async function previewOwnRules(
  { transact, ...dependencies }: OwnRulesChangeDependencies & { transact: Transact },
  ctx: SecurityContext,
  input: OwnRulesInput,
  apply: (start: ChangeStart) => Applied,
): Promise<OwnRulesPreview> {
  const employeeId = parseUuid(input.employeeId);
  if (!employeeId) throw employeeNotFound();
  const from = parseDateField("startDate", input.startDate);
  return rolledBack(transact, async (tx) => {
    // In the change's own lock order, which the first run of the engine would break.
    await dependencies.employees.trusted(tx).holdWrites();
    await timeOffPolicyRepository(tx).lockPolicies();
    const readBalances = async () => {
      const years = await calculateLeaveYears(dependencies, ctx, tx, {
        employeeIds: [employeeId],
        from,
      });
      return (years.get(employeeId) ?? []).filter(
        ({ timeOffType }) => timeOffType.id === input.timeOffTypeId.toLowerCase(),
      );
    };
    const before = await readBalances();
    await changeOwnRules(dependencies, ctx, tx, input, apply, { preview: true });
    return { before, after: await readBalances() };
  });
}
