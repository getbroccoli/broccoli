import { usePayloadMutation } from "@getbroccoli/web-sdk/data";
import { useViewer } from "@getbroccoli/web-sdk/people";
import { DiscardPrompt } from "@getbroccoli/web-sdk/ui";
import { useState } from "react";
import { toast } from "sonner";

import {
  type ExpensePartsFragment,
  MyExpensesDocument,
  UpdatePerDiemDocument,
} from "../__generated__/graphql";
import { BackLink } from "../BackLink";
import { ExpenseActions } from "../ExpensePage/ExpenseActions";
import { ExpenseClaimState } from "../ExpensePage/ExpenseClaimState";
import { ExpenseLayoutHeader } from "../ExpensePage/ExpenseLayout";
import { isClaimable, lockedReason } from "../ExpensePage/lockedReason";
import { invalidPerDiemTimes } from "../expenseText";
import { failureText } from "../failureText";
import { t } from "../i18n";
import { useClosedPageFailure } from "../useClosedPageFailure";
import { WarningChips } from "../WarningChips";

import { PerDiemForm } from "./PerDiemForm";
import { perDiemInput, perDiemValuesOf } from "./perDiemValues";

type Props = {
  expense: ExpensePartsFragment & { perDiem: NonNullable<ExpensePartsFragment["perDiem"]> };
};

/** A saved per diem trip: changed while it is not claimed or rejected, then deleted or claimed. */
export function PerDiemExpense({ expense }: Props) {
  const [dirty, setDirty] = useState(false);
  const reportIfClosed = useClosedPageFailure();
  const [update, { loading, error, payloadError }] = usePayloadMutation(UpdatePerDiemDocument, {
    refetch: [MyExpensesDocument],
  });
  const claimable = isClaimable(expense);
  const viewer = useViewer();
  const initial = perDiemValuesOf(expense);

  return (
    <>
      <DiscardPrompt unsaved={dirty} saving={loading} />
      <ExpenseLayoutHeader
        back={<BackLink kind="expenses" employeeId={expense.employeeId} />}
        title={expense.description ?? t("perDiem.new")}
        subtitle={<ExpenseClaimState expense={expense} />}
        actions={claimable && <ExpenseActions expense={expense} claimBlocked={dirty} />}
      />
      {expense.warnings.length > 0 && (
        <div className="mb-6">
          <WarningChips warnings={expense.warnings} />
        </div>
      )}
      <PerDiemForm
        key={JSON.stringify(initial)}
        initial={initial}
        expenseId={expense.id}
        stored={{ lines: expense.lines, total: expense.total }}
        lockedReason={lockedReason(expense, viewer.employee?.id)}
        saving={loading}
        failure={failureText({ payloadError, error })}
        invalidTimes={invalidPerDiemTimes(payloadError)}
        onDirtyChange={setDirty}
        onSave={async (values) => {
          const input = perDiemInput(values);
          try {
            await update({ variables: { input: { id: expense.id, ...input } } });
            setDirty(false);
            toast(t("expense.saved"));
          } catch (failure) {
            // The form shows the failure while it is open.
            reportIfClosed(failure);
          }
        }}
      />
    </>
  );
}
