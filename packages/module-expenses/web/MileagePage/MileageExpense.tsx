import { usePayloadMutation } from "@getbroccoli/web-sdk/data";
import { useViewer } from "@getbroccoli/web-sdk/people";
import { DiscardPrompt } from "@getbroccoli/web-sdk/ui";
import { useState } from "react";
import { toast } from "sonner";

import {
  type ExpensePartsFragment,
  MyExpensesDocument,
  UpdateMileageDocument,
} from "../__generated__/graphql";
import { BackLink } from "../BackLink";
import { ExpenseActions } from "../ExpensePage/ExpenseActions";
import { ExpenseClaimState } from "../ExpensePage/ExpenseClaimState";
import { isClaimable, lockedReason } from "../ExpensePage/lockedReason";
import { failureText } from "../failureText";
import { t } from "../i18n";
import { useClosedPageFailure } from "../useClosedPageFailure";

import { MileageScreen } from "./MileageScreen";
import { mileageInput, mileageValuesOf } from "./mileageValues";

type Props = {
  expense: ExpensePartsFragment & {
    mileage: NonNullable<ExpensePartsFragment["mileage"]>;
  };
};

/** A saved mileage journey: changed while it is not claimed or rejected, then deleted or claimed. */
export function MileageExpense({ expense }: Props) {
  const [dirty, setDirty] = useState(false);
  const reportIfClosed = useClosedPageFailure();
  const [update, { loading, error, payloadError }] = usePayloadMutation(UpdateMileageDocument, {
    refetch: [MyExpensesDocument],
  });
  const claimable = isClaimable(expense);
  const viewer = useViewer();
  const initial = mileageValuesOf({ ...expense, spendDate: expense.spendDate ?? "" });

  return (
    <>
      <DiscardPrompt unsaved={dirty} saving={loading} />
      <MileageScreen
        key={JSON.stringify(initial)}
        initial={initial}
        expenseId={expense.id}
        claimed={!claimable}
        lockedReason={lockedReason(expense, viewer.employee?.id)}
        back={<BackLink kind="expenses" employeeId={expense.employeeId} />}
        state={<ExpenseClaimState expense={expense} />}
        stored={expense.lines}
        storedTotal={expense.total}
        saving={loading}
        warnings={expense.warnings}
        failure={failureText({ payloadError, error })}
        onDirtyChange={setDirty}
        onSave={async (values) => {
          try {
            await update({ variables: { input: { id: expense.id, ...mileageInput(values) } } });
            setDirty(false);
            toast(t("expense.saved"));
          } catch (failure) {
            // The form shows the failure while it is open.
            reportIfClosed(failure);
          }
        }}
        actions={claimable && <ExpenseActions expense={expense} claimBlocked={dirty} />}
      />
    </>
  );
}
