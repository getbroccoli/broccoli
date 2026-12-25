import { formatMoneyValue } from "@getbroccoli/web-sdk/format";
import { Button } from "@getbroccoli/web-sdk/ui";
import { useState } from "react";

import type { ExpensePartsFragment } from "../__generated__/graphql";
import { ClaimDialog } from "../ExpensesPage/ClaimDialog";
import { t } from "../i18n";

import { DeleteExpenseButton } from "./DeleteExpenseButton";

type Props = {
  expense: Pick<ExpensePartsFragment, "id" | "total" | "access">;
  /** True while the page holds unsaved changes or is still reading a receipt. */
  claimBlocked: boolean;
};

/** Delete and Claim on a not-claimed expense's page. Claim waits for a saved total. */
export function ExpenseActions({ expense, claimBlocked }: Props) {
  const [claiming, setClaiming] = useState(false);
  return (
    <>
      {expense.access.canDelete && <DeleteExpenseButton expenseId={expense.id} />}
      <Button disabled={claimBlocked || expense.total === null} onClick={() => setClaiming(true)}>
        {t("expenses.claim")}
      </Button>
      {claiming && expense.total && (
        <ClaimDialog
          expenseIds={[expense.id]}
          total={formatMoneyValue(expense.total)}
          onClose={() => setClaiming(false)}
        />
      )}
    </>
  );
}
