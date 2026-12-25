import { dayMonthYear } from "@getbroccoli/web-sdk/format";

import { submittedDay } from "./expenseText";
import { t } from "./i18n";

/**
 * Who a claim waits for and since when, such as "Finance" and "since 16 Dec 2026"; null when over.
 * `withWho` is the same where no "Waiting for" heading shows, such as "With Finance".
 */
export function claimWait(
  claim: {
    status: string;
    approvalHolder: { since: string } | null;
    approvedAt: string | null;
    paidOn: string | null;
  },
  /** Null while the names load, so the fallback does not flash. */
  holderName: string | null,
): { who: string; withWho: string; when: string } | null {
  const { status, approvalHolder, approvedAt, paidOn } = claim;
  if (status === "SUBMITTED" && approvalHolder) {
    return {
      ...holder(holderName),
      when: since(approvalHolder.since),
    };
  }
  if (status === "TO_PAY") {
    return {
      who: t("claim.wait.finance"),
      withWho: t("claim.wait.withFinance"),
      when: approvedAt ? since(approvedAt) : "",
    };
  }
  if (status === "PAID" && paidOn) {
    return {
      who: t("claim.wait.nobody"),
      withWho: "",
      when: t("claim.wait.paid", { date: dayMonthYear(paidOn) }),
    };
  }
  return null;
}

function holder(name: string | null): { who: string; withWho: string } {
  if (name === null) return { who: "", withWho: "" };
  if (!name) return { who: t("claim.wait.approver"), withWho: t("claim.wait.withApprover") };
  return { who: name, withWho: t("claim.wait.with", { name }) };
}

function since(instant: string): string {
  return t("claim.wait.since", { date: submittedDay(instant) });
}
