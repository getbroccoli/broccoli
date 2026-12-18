import type { BeforeCommitHandler, Tx } from "@getbroccoli/sdk/db";
import type { DomainEvents } from "@getbroccoli/sdk/events";
import type { CauseKind } from "@getbroccoli/sdk/records";
import { PrincipalSecurityContext } from "@getbroccoli/sdk/security";

import { claimRepository, type ExpenseDecision, expenseRepository, type StoredClaim } from "../db";
import { CLAIM_RECORD_TYPE } from "./claimRecordType";
import type { ExpensesDependencies } from "./dependencies";
import { EXPENSE_RECORD_TYPE } from "./expenseRecordType";

const SYSTEM = PrincipalSecurityContext.system();

type Cause = { kind: CauseKind; ref: string };

/** Decides claims whose approval finished: their expenses as the approver decided each. */
export function finishClaimApprovals(
  dependencies: Pick<ExpensesDependencies, "records" | "logger">,
): BeforeCommitHandler {
  return async (tx, events) => {
    for (const event of events) {
      if (
        event.type === "approvals.approval_finished" &&
        event.payload.recordType === CLAIM_RECORD_TYPE
      ) {
        await finishClaimApproval(dependencies, tx, event.payload);
      }
    }
  };
}

async function finishClaimApproval(
  { records, logger }: Pick<ExpensesDependencies, "records" | "logger">,
  tx: Tx,
  finished: DomainEvents["approvals.approval_finished"],
): Promise<void> {
  const claim = await claimRepository(tx).lock(finished.recordId);
  // A withdrawn claim cancelled its own approval; a replaced one waits for the new run.
  if (claim?.status !== "submitted" || finished.endedWithoutOutcome === "replaced") return;
  const ref: Cause = { kind: "PROCESS_RUN", ref: finished.runId };
  if (!finished.outcome) {
    await withdrawUndecided(records, tx, claim, ref);
    logger.info({ claimId: claim.id, runId: finished.runId }, "Withdrew an undecided claim");
    return;
  }
  const { approvedCount, rejectedCount } = await decideClaim(
    records,
    tx,
    claim,
    finished,
    finished.outcome.byEmployeeId,
  );
  logger.info(
    { claimId: claim.id, runId: finished.runId, approvedCount, rejectedCount },
    "Decided an expense claim",
  );
}

/** Each expense becomes approved or rejected; the claim is to pay for the approved ones, or closed. */
async function decideClaim(
  records: ExpensesDependencies["records"],
  tx: Tx,
  claim: StoredClaim,
  finished: DomainEvents["approvals.approval_finished"],
  byEmployeeId: string | null,
): Promise<{ approvedCount: number; rejectedCount: number }> {
  const ref: Cause = { kind: "PROCESS_RUN", ref: finished.runId };
  const decisions: ExpenseDecision[] = finished.items.map(({ recordId, code, comment }) => ({
    id: recordId,
    status: code,
    comment: comment ?? null,
  }));
  const expenses = expenseRepository(tx);
  const decided = await expenses.findByIds(decisions.map(({ id }) => id));
  await expenses.decide(claim.id, decisions, { at: new Date(), byEmployeeId });
  const approvedIds = new Set(
    decisions.filter(({ status }) => status === "approved").map(({ id }) => id),
  );
  const totalMinor = decided
    .filter(({ id }) => approvedIds.has(id))
    .reduce((sum, { totalMinor }) => sum + totalMinor, 0n);
  const status = approvedIds.size > 0 ? "to_pay" : "closed";
  await claimRepository(tx).decide(claim.id, status, totalMinor);
  await records.trusted(tx).appendHistory(SYSTEM, {
    recordType: EXPENSE_RECORD_TYPE,
    operation: "UPDATED",
    cause: ref,
    records: decisions.map(({ id, status, comment }) => ({
      recordId: id,
      changes: [
        { field: "status", oldValue: "submitted", newValue: status },
        { field: "decidedByEmployeeId", oldValue: null, newValue: byEmployeeId },
        { field: "decisionComment", oldValue: null, newValue: comment },
      ],
    })),
  });
  await appendClaimStatus(records, tx, claim, status, ref, [
    { field: "total", oldValue: String(claim.totalMinor), newValue: String(totalMinor) },
  ]);
  return { approvedCount: approvedIds.size, rejectedCount: decisions.length - approvedIds.size };
}

/** An approval that ended with nobody deciding gives the expenses back to their employee. */
async function withdrawUndecided(
  records: ExpensesDependencies["records"],
  tx: Tx,
  claim: StoredClaim,
  ref: Cause,
): Promise<void> {
  const released = await expenseRepository(tx).releaseClaim(claim.id);
  await claimRepository(tx).withdraw(claim.id);
  await records.trusted(tx).appendHistory(SYSTEM, {
    recordType: EXPENSE_RECORD_TYPE,
    operation: "UPDATED",
    cause: ref,
    records: released.map((recordId) => ({
      recordId,
      changes: [{ field: "status", oldValue: "submitted", newValue: "not_claimed" }],
    })),
  });
  await appendClaimStatus(records, tx, claim, "withdrawn", ref, []);
}

async function appendClaimStatus(
  records: ExpensesDependencies["records"],
  tx: Tx,
  claim: StoredClaim,
  status: string,
  cause: Cause,
  more: { field: string; oldValue: string; newValue: string }[],
): Promise<void> {
  await records.trusted(tx).appendHistory(SYSTEM, {
    recordType: CLAIM_RECORD_TYPE,
    operation: "UPDATED",
    cause,
    records: [
      {
        recordId: claim.id,
        changes: [{ field: "status", oldValue: claim.status, newValue: status }, ...more],
      },
    ],
  });
}
