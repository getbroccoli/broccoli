import { StatusPill, type StatusTone } from "@getbroccoli/web-sdk/ui";

import type { ExpenseStatus } from "./__generated__/graphql";
import { t } from "./i18n";

type Props = { status: ExpenseStatus; decisionComment?: string | null };

/** Where an expense stands; a rejected one says why. */
export function ExpenseStatusPill({ status, decisionComment }: Props) {
  return (
    <StatusPill tone={TONE[status]}>
      {status === "REJECTED" && decisionComment
        ? t("expenses.status.rejectedFor", { reason: decisionComment })
        : t(`expenses.status.${status}`)}
    </StatusPill>
  );
}

const TONE: Record<ExpenseStatus, StatusTone> = {
  NOT_CLAIMED: "NEUTRAL",
  SUBMITTED: "PENDING",
  APPROVED: "POSITIVE",
  REJECTED: "NEGATIVE",
};
