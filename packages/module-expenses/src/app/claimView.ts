import type { Orm, Tx } from "@getbroccoli/sdk/db";
import type { Money } from "@getbroccoli/sdk/money";

import { type ClaimApproval, claimRepository, type StoredClaim } from "../db";

/** A claim as screens show it, with how many expenses wait in it and who approved them. */
export interface ClaimView extends Omit<
  StoredClaim,
  "submittedTotalMinor" | "totalMinor" | "totalCurrency"
> {
  submittedTotal: Money;
  total: Money;
  expenseCount: number;
  /** The employee who approved one of its expenses, when one did. */
  approvedByEmployeeId: string | null;
  /** When its expenses were approved, when one was. */
  approvedAt: Date | null;
}

/** The claims as screens show them. */
export async function toClaimViews(
  db: Orm | Tx,
  claims: readonly StoredClaim[],
): Promise<ClaimView[]> {
  const repository = claimRepository(db);
  const ids = claims.map(({ id }) => id);
  const [counts, approvals] = await Promise.all([
    repository.countExpenses(ids),
    repository.approvalsOf(ids),
  ]);
  return claims.map((claim) =>
    claimView(claim, counts.get(claim.id) ?? 0, approvals.get(claim.id)),
  );
}

function claimView(claim: StoredClaim, expenseCount: number, approval: ClaimApproval | undefined) {
  const { submittedTotalMinor, totalMinor, totalCurrency, ...fields } = claim;
  return {
    ...fields,
    submittedTotal: { minor: submittedTotalMinor, currency: totalCurrency },
    total: { minor: totalMinor, currency: totalCurrency },
    expenseCount,
    approvedByEmployeeId: approval?.employeeId ?? null,
    approvedAt: approval?.at ?? null,
  };
}
