import { type ApprovalRequest, MANAGER_APPROVAL } from "@getbroccoli/sdk/approvals";
import type { BeforeCommitHandler } from "@getbroccoli/sdk/db";
import type { Employee } from "@getbroccoli/sdk/employees";
import { moneyText } from "@getbroccoli/sdk/money";

import { claimRepository, expenseRepository, type StoredClaim, type StoredExpense } from "../db";
import { announceClaim } from "./announceChange";
import { CLAIM_RECORD_TYPE } from "./claimRecordType";
import type { ExpensesDependencies } from "./dependencies";
import { EXPENSE_RECORD_TYPE } from "./expenseRecordType";

/** What a claim asks its employee's manager, with one decision per expense, earliest first. */
export function claimApprovalRequest({
  claim,
  employee,
  expenses,
}: {
  claim: StoredClaim;
  employee: Employee;
  expenses: readonly StoredExpense[];
}): ApprovalRequest {
  const name = `${employee.firstName} ${employee.lastName}`;
  const count = expensesText(expenses.length);
  const total = moneyText({ minor: claim.totalMinor, currency: claim.totalCurrency });
  return {
    approvalProcessKey: MANAGER_APPROVAL,
    record: { recordType: CLAIM_RECORD_TYPE, recordId: claim.id },
    requesterEmployeeId: claim.employeeId,
    title: claim.title ? `${name}'s claim: ${claim.title}` : `${name}'s claim of ${count}`,
    description: `${count} · ${total}. ${expenses.length === 1 ? "Approve or reject it." : "Approve or reject each expense. Approved ones are paid as one claim."}`,
    items: expenses
      .toSorted((a, b) => (a.spendDate ?? "").localeCompare(b.spendDate ?? ""))
      .map(({ id }) => ({ record: { recordType: EXPENSE_RECORD_TYPE, recordId: id } })),
    requireRejectReason: true,
  };
}

/**
 * Asks again for the claims that wait on someone as their employee's manager once they no longer
 * are: the new manager decides them, or whoever a new claim without a manager goes to.
 */
export function moveClaimsToNewManager({
  approvals,
  employees,
  logger,
}: Pick<ExpensesDependencies, "approvals" | "employees" | "logger">): BeforeCommitHandler {
  return async (tx, events) => {
    for (const event of events) {
      if (event.type !== "employees.manager_changed") continue;
      const { employeeIds, previousManagerId } = event.payload;
      // Not locked: a decision takes its task before its claim, and moving takes the task too.
      const claims = await claimRepository(tx).findSubmitted(employeeIds);
      if (claims.length === 0) continue;
      const people = await employees.trusted(tx).read(claims.map(({ employeeId }) => employeeId));
      const expensesOf = Map.groupBy(
        await expenseRepository(tx).findByClaimIds(claims.map(({ id }) => id)),
        ({ claimId }) => claimId,
      );
      for (const claim of claims) {
        const employee = people.get(claim.employeeId)!;
        const moved = await approvals.trusted(tx).moveApproval({
          fromEmployeeId: previousManagerId,
          reason: `${employee.firstName}'s manager changed.`,
          request: claimApprovalRequest({
            claim,
            employee,
            expenses: expensesOf.get(claim.id) ?? [],
          }),
        });
        if (!moved) continue;
        announceClaim(tx, claim.id, "UPDATED");
        logger.info({ claimId: claim.id }, "Moved a claim's approval to a new approver");
      }
    }
  };
}

function expensesText(count: number): string {
  return `${count} expense${count === 1 ? "" : "s"}`;
}
