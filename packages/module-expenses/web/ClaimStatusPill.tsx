import { StatusPill, type StatusTone } from "@getbroccoli/web-sdk/ui";

import type { ExpenseClaimStatus } from "./__generated__/graphql";
import { t } from "./i18n";

type Props = { status: ExpenseClaimStatus };

/** Where a claim stands. */
export function ClaimStatusPill({ status }: Props) {
  return <StatusPill tone={TONE[status]}>{t(`expenses.claimStatus.${status}`)}</StatusPill>;
}

const TONE: Record<ExpenseClaimStatus, StatusTone> = {
  SUBMITTED: "PENDING",
  WITHDRAWN: "NEUTRAL",
  TO_PAY: "PENDING",
  CLOSED: "NEUTRAL",
  PAID: "POSITIVE",
};
