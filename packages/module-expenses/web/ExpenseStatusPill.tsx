import { StatusPill, type StatusTone } from "@getbroccoli/web-sdk/ui";

import type { ExpenseStatus } from "./__generated__/graphql";
import { t } from "./i18n";

type Props = { status: ExpenseStatus; decisionComment?: string | null };

/** Where an expense stands; a rejected one says why. */
export function ExpenseStatusPill({ status, decisionComment }: Props) {
  const reason = status === "REJECTED" && decisionComment;
  return (
    <StatusPill
      tone={TONE[status]}
      className={reason ? "max-w-56 rounded-[10px] wrap-anywhere whitespace-normal" : undefined}
    >
      {reason ? t("expenses.status.rejectedFor", { reason }) : t(`expenses.status.${status}`)}
    </StatusPill>
  );
}

const TONE: Record<ExpenseStatus, StatusTone> = {
  NOT_CLAIMED: "NEUTRAL",
  SUBMITTED: "PENDING",
  APPROVED: "POSITIVE",
  REJECTED: "NEGATIVE",
};
