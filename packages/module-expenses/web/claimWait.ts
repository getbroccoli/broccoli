import { dayMonthYear } from "@getbroccoli/web-sdk/format";

import { submittedDay } from "./expenseText";
import { t } from "./i18n";

/** Who a claim waits for and since when, such as "Finance" and "since 16 Dec 2026"; null when over. */
export function claimWait(
  claim: {
    status: string;
    approvalHolder: { since: string } | null;
    approvedAt: string | null;
    paidOn: string | null;
  },
  /** Null while the names load, so the fallback does not flash. */
  holderName: string | null,
): { who: string; when: string } | null {
  const { status, approvalHolder, approvedAt, paidOn } = claim;
  if (status === "SUBMITTED" && approvalHolder) {
    return {
      who: holderName === null ? "" : holderName || t("claim.wait.approver"),
      when: since(approvalHolder.since),
    };
  }
  if (status === "TO_PAY") {
    return {
      who: t("claim.wait.finance"),
      when: approvedAt ? since(approvedAt) : "",
    };
  }
  if (status === "PAID" && paidOn) {
    return {
      who: t("claim.wait.nobody"),
      when: t("claim.wait.paid", { date: dayMonthYear(paidOn) }),
    };
  }
  return null;
}

function since(instant: string): string {
  return t("claim.wait.since", { date: submittedDay(instant) });
}
