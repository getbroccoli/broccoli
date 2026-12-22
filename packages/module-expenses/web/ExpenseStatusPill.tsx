import { cn, StatusPill, type StatusTone } from "@getbroccoli/web-sdk/ui";

import type { ExpenseStatus } from "./__generated__/graphql";
import { t } from "./i18n";

type Props = { status: ExpenseStatus; decisionComment?: string | null; inList?: boolean };

/** Where an expense stands; a rejected one says why. */
export function ExpenseStatusPill({ status, decisionComment, inList }: Props) {
  const reason = status === "REJECTED" && decisionComment;
  return (
    <StatusPill
      tone={TONE[status]}
      className={
        reason
          ? cn(
              "rounded-[10px] wrap-anywhere whitespace-normal",
              inList ? "w-max max-w-[min(14rem,50vw)]" : "max-w-56",
            )
          : undefined
      }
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
