import { ApplicationError, parseUuid } from "@getbroccoli/sdk";
import type { CalendarDate } from "@getbroccoli/sdk/dates";
import type { Tx } from "@getbroccoli/sdk/db";
import { isInRecordScope, type SecurityContext } from "@getbroccoli/sdk/security";

import { claimRepository, type StoredClaim } from "../db";
import {
  MAX_PAID_CLAIMS,
  type PaymentMethod,
  paidToSnapshot,
  parsePaidOn,
  parsePaymentMethod,
  parseReason,
  parseReference,
} from "../domain";
import { CLAIM, CLAIM_RECORD_TYPE } from "./claimRecordType";
import { toClaimViews, type ClaimView } from "./claimView";
import type { ExpensesDependencies } from "./dependencies";
import type { ExpenseView } from "./expenseView";
import { colleaguesWhoPay, refuseOwnClaim } from "./ownClaimPayment";
import {
  logRefusal,
  lockedToPay,
  mayUpdateClaim,
  parsedIds,
  paymentChanges,
  refuseUnlessToPay,
} from "./payoutShared";
import { sendBack } from "./sendBack";

/** Paying claims outside Broccoli, undoing a payment, and sending expenses back. */
export interface PayoutService {
  /**
   * Marks claims paid with one date, method and reference. NOT_FOUND when any claim is missing or
   * out of scope, CONFLICT when one is not to pay, a bank transfer has no account, or one is the
   * caller's own and a colleague can pay it. All or nothing.
   */
  markPaid(
    ctx: SecurityContext,
    input: {
      claimIds: readonly string[];
      paidOn: string;
      method: string;
      reference: string | null;
    },
    today: CalendarDate,
  ): Promise<ClaimView[]>;
  /**
   * For each of these employees who is the caller, the ids of the colleagues who have to pay their
   * claims, by name; only colleagues the caller may read. Left out when the caller may pay them, or
   * pays no claims.
   */
  readColleaguesWhoPay(
    ctx: SecurityContext,
    employeeIds: readonly string[],
  ): Promise<Map<string, string[]>>;
  /** Puts a paid claim back to to pay. The reason is kept on its history and emailed. */
  undoPaid(ctx: SecurityContext, input: { claimId: string; reason: string }): Promise<ClaimView>;
  /**
   * Rejects approved expenses of to-pay claims. A claim left with nothing approved closes. NOT_FOUND
   * when any expense is missing or its claim is out of the caller's update scope.
   */
  sendBack(
    ctx: SecurityContext,
    input: { expenseIds: readonly string[]; reason: string },
  ): Promise<ExpenseView[]>;
}

type Deps = ExpensesDependencies;

/** A payment the caller asked to record. */
interface Payment {
  paidOn: CalendarDate;
  method: PaymentMethod;
  reference: string | null;
}

export function createPayoutService(deps: Deps): PayoutService {
  return {
    markPaid: (ctx, input, today) => markPaid(deps, ctx, input, today),
    readColleaguesWhoPay: (ctx, employeeIds) => readColleaguesWhoPay(deps, ctx, employeeIds),
    undoPaid: (ctx, input) => undoPaid(deps, ctx, input),
    sendBack: (ctx, input) => sendBack(deps, ctx, input),
  };
}

async function markPaid(
  deps: Deps,
  caller: SecurityContext,
  input: { claimIds: readonly string[]; paidOn: string; method: string; reference: string | null },
  today: CalendarDate,
): Promise<ClaimView[]> {
  const ids = parsedIds(input.claimIds, MAX_PAID_CLAIMS, "claimIds", "There is no such claim.");
  const payment = {
    paidOn: parsePaidOn(input.paidOn, today),
    method: parsePaymentMethod(input.method),
    reference: parseReference(input.reference),
  };
  try {
    const paid = await deps.transact((tx) => payClaims(deps, caller, tx, ids, payment));
    deps.logger.info(
      { claimIds: ids, method: payment.method, count: ids.length },
      "Marked claims paid",
    );
    return paid;
  } catch (error) {
    logRefusal(deps.logger, error, "Refused to mark claims paid");
    throw error;
  }
}

async function payClaims(
  deps: Deps,
  caller: SecurityContext,
  tx: Tx,
  ids: readonly string[],
  payment: Payment,
): Promise<ClaimView[]> {
  const ctx = deps.records.securityForWrite(caller, tx);
  const preview = await claimRepository(tx).findByIds(ids);
  await refuseUnlessToPay(ctx, preview, ids);
  await refuseOwnClaim(deps, ctx, tx, preview);
  // Bank details use another connection, so they are read before these rows are locked.
  const paidTo = await paidToByEmployee(deps, ctx, tx, preview, payment.method);
  const claims = await lockedToPay(ctx, tx, ids);
  const batchId = crypto.randomUUID();
  const stored = [];
  for (const claim of claims) {
    stored.push(
      await markOnePaid(tx, claim, payment, paidTo.get(claim.employeeId) ?? null, batchId),
    );
  }
  await appendPaid(deps, tx, ctx, claims, stored, batchId);
  await queuePaid(deps, tx, caller, stored, batchId);
  return toClaimViews(tx, stored);
}

async function readColleaguesWhoPay(
  deps: Deps,
  ctx: SecurityContext,
  employeeIds: readonly string[],
): Promise<Map<string, string[]>> {
  const scope = await ctx.recordScope(CLAIM, "update");
  const paidByCaller = employeeIds.filter((id) => isInRecordScope(scope, id));
  const payers = await deps.transact((tx) => colleaguesWhoPay(deps, ctx, tx, paidByCaller));
  const readable = await deps.employees.read(ctx, [...new Set([...payers.values()].flat())]);
  return new Map([...payers].map(([id, ids]) => [id, ids.filter((payer) => readable.has(payer))]));
}

async function markOnePaid(
  tx: Tx,
  claim: StoredClaim,
  payment: Payment,
  paidTo: string | null,
  batchId: string,
): Promise<StoredClaim> {
  return claimRepository(tx).markPaid(claim.id, {
    paidOn: payment.paidOn,
    paymentMethod: payment.method,
    paymentReference: payment.reference,
    paidTo,
    paymentBatchId: batchId,
  });
}

async function undoPaid(
  deps: Deps,
  caller: SecurityContext,
  input: { claimId: string; reason: string },
): Promise<ClaimView> {
  const id = parseUuid(input.claimId);
  const reason = parseReason(input.reason);
  try {
    const undone = await deps.transact((tx) => undoClaim(deps, caller, tx, id, reason));
    deps.logger.info({ claimId: id }, "Undid a claim payment");
    return undone;
  } catch (error) {
    logRefusal(deps.logger, error, "Refused to undo a claim payment");
    throw error;
  }
}

async function undoClaim(
  deps: Deps,
  caller: SecurityContext,
  tx: Tx,
  id: string | null,
  reason: string,
): Promise<ClaimView> {
  const ctx = deps.records.securityForWrite(caller, tx);
  const claim = id ? await claimRepository(tx).lock(id) : null;
  if (!claim || !(await mayUpdateClaim(ctx, claim.employeeId))) {
    throw new ApplicationError("NOT_FOUND", "There is no such claim.");
  }
  if (claim.status !== "paid") {
    throw new ApplicationError("CONFLICT", "This claim is not paid.");
  }
  const undone = await claimRepository(tx).undoPaid(claim.id);
  await deps.records.trusted(tx).appendHistory(ctx, {
    recordType: CLAIM_RECORD_TYPE,
    operation: "UPDATED",
    cause: { kind: "expenses.payment_undone", ref: claim.id },
    reason,
    records: [{ recordId: claim.id, changes: paymentChanges(claim, undone) }],
  });
  await deps.notifications.trusted(tx).notify({
    recipientEmployeeId: claim.employeeId,
    byEmployeeId: caller.user?.employeeId ?? null,
    emailTemplateKey: "expenses.payment_undone",
    record: { recordType: CLAIM_RECORD_TYPE, recordId: claim.id },
    key: `undone:${claim.id}:${crypto.randomUUID()}`,
  });
  return (await toClaimViews(tx, [undone]))[0]!;
}

/** The masked account for a bank transfer; payroll and other store none. Missing details are refused. */
async function paidToByEmployee(
  deps: Deps,
  ctx: SecurityContext,
  tx: Tx,
  claims: readonly StoredClaim[],
  method: PaymentMethod,
): Promise<Map<string, string | null>> {
  if (method !== "bank_transfer") return new Map(claims.map((claim) => [claim.employeeId, null]));
  const employeeIds = [...new Set(claims.map((claim) => claim.employeeId))];
  const accounts = await deps.bankAccounts.read(ctx, employeeIds);
  const people = await deps.employees.trusted(tx).read(employeeIds);
  const paidTo = new Map<string, string | null>();
  for (const employeeId of employeeIds) {
    const account = accounts.get(employeeId);
    if (!account) {
      const person = people.get(employeeId);
      const name = person ? `${person.firstName} ${person.lastName}` : "This employee";
      throw new ApplicationError(
        "CONFLICT",
        account === null
          ? `${name} has no bank details.`
          : `You can’t see ${name}’s bank details, so you can’t mark this paid by bank transfer. Choose another method, or ask an admin for access.`,
      );
    }
    paidTo.set(employeeId, paidToSnapshot(account.sortCode, account.accountNumber));
  }
  return paidTo;
}

async function appendPaid(
  deps: Deps,
  tx: Tx,
  ctx: SecurityContext,
  before: readonly StoredClaim[],
  after: readonly StoredClaim[],
  batchId: string,
): Promise<void> {
  const next = new Map(after.map((claim) => [claim.id, claim]));
  await deps.records.trusted(tx).appendHistory(ctx, {
    recordType: CLAIM_RECORD_TYPE,
    operation: "UPDATED",
    cause: { kind: "expenses.marked_paid", ref: batchId },
    records: before.map((claim) => ({
      recordId: claim.id,
      changes: paymentChanges(claim, next.get(claim.id)!),
    })),
  });
}

async function queuePaid(
  deps: Deps,
  tx: Tx,
  caller: SecurityContext,
  claims: readonly StoredClaim[],
  batchId: string,
): Promise<void> {
  const byEmployee = Map.groupBy(claims, (claim) => claim.employeeId);
  for (const [employeeId, employeeClaims] of byEmployee) {
    await deps.notifications.trusted(tx).notify({
      recipientEmployeeId: employeeId,
      byEmployeeId: caller.user?.employeeId ?? null,
      emailTemplateKey: "expenses.claim_paid",
      record: { recordType: CLAIM_RECORD_TYPE, recordId: employeeClaims[0]!.id },
      key: `paid:${batchId}:${employeeId}`,
    });
  }
}
