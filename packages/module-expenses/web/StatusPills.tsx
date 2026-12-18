import { StatusPill, type StatusTone } from "@getbroccoli/web-sdk/ui";

import type { ExpenseClaimStatus, ExpenseStatus } from "./__generated__/graphql";
import { t } from "./i18n";

const EXPENSE_TONE: Record<ExpenseStatus, StatusTone> = {
  NOT_CLAIMED: "NEUTRAL",
  SUBMITTED: "PENDING",
  APPROVED: "POSITIVE",
  REJECTED: "NEGATIVE",
};

const CLAIM_TONE: Record<ExpenseClaimStatus, StatusTone> = {
  SUBMITTED: "PENDING",
  WITHDRAWN: "NEUTRAL",
  TO_PAY: "PENDING",
  CLOSED: "NEUTRAL",
};

/** Where an expense stands; a rejected one says why. */
export function ExpenseStatusPill({
  status,
  decisionComment,
}: {
  status: ExpenseStatus;
  decisionComment?: string | null;
}) {
  return (
    <StatusPill tone={EXPENSE_TONE[status]}>
      {status === "REJECTED" && decisionComment
        ? t("expenses.status.rejectedFor", { reason: decisionComment })
        : t(`expenses.status.${status}`)}
    </StatusPill>
  );
}

/** Where a claim stands. */
export function ClaimStatusPill({ status }: { status: ExpenseClaimStatus }) {
  return <StatusPill tone={CLAIM_TONE[status]}>{t(`expenses.claimStatus.${status}`)}</StatusPill>;
}
