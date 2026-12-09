import type { Tx } from "@getbroccoli/sdk/db";
import type { TermsMembership, TermsMovePreview } from "@getbroccoli/sdk/employees";

import { employmentRepository, termsRepository } from "../../db";
import { planTermsMove } from "../../domain";

/**
 * Each employee's terms over time, by id; with `move`, as they would be after it, for the people
 * it would move.
 */
export async function readMemberships(
  tx: Tx,
  employeeIds: readonly string[],
  move?: TermsMovePreview,
): Promise<Map<string, TermsMembership[]>> {
  const memberships = await termsRepository(tx).findMemberships(employeeIds);
  if (!move) {
    return memberships;
  }
  const employments = await employmentRepository(tx).findPeriods(employeeIds);
  return new Map(
    employeeIds.map((id) => {
      const plan = planTermsMove(
        { memberships: memberships.get(id) ?? [], employments: employments.get(id) ?? [] },
        move.termsId,
        move.startDate,
      );
      return [id, plan.kind === "move" ? plan.memberships : (memberships.get(id) ?? [])];
    }),
  );
}
