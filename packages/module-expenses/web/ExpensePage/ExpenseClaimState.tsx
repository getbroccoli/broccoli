import type { ReactNode } from "react";

import { ExpenseOwner } from "../ExpenseOwner";
import { expenseDay } from "../expenseText";
import { t } from "../i18n";

import { ClaimLink } from "./ClaimLink";

type ClaimRef = { id: string; title?: string | null; submittedAt: string };

type Props = {
  expense: {
    employeeId: string;
    spendDate: string | null;
    createdAt: string;
    claim: ClaimRef | null;
    rejectedFromClaim: ClaimRef | null;
    decisionComment: string | null;
  };
};

/** Whose expense it is and where it stands: in a claim, rejected from one, or not claimed yet, with its day. */
export function ExpenseClaimState({ expense }: Props) {
  return (
    <>
      <ExpenseOwner employeeId={expense.employeeId} />
      {standing(expense)}
    </>
  );
}

function standing(expense: Props["expense"]): ReactNode {
  const date = expenseDay(expense.spendDate, expense.createdAt);
  if (expense.claim) {
    return (
      <>
        <ClaimLink claim={expense.claim} />
        {` · ${date}`}
      </>
    );
  }
  if (expense.rejectedFromClaim) {
    return (
      <>
        {t("expense.rejectedFrom")}
        <ClaimLink claim={expense.rejectedFromClaim} />
        {t("expense.rejectedFor", { reason: expense.decisionComment ?? "", date })}
      </>
    );
  }
  return t("expense.notClaimed", { date });
}
