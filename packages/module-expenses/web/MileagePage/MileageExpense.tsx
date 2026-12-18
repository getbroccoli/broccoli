import { usePayloadMutation } from "@getbroccoli/web-sdk/data";
import { Button } from "@getbroccoli/web-sdk/ui";
import { useState } from "react";
import { toast } from "sonner";

import {
  type ExpensePartsFragment,
  MyExpensesDocument,
  UpdateMileageDocument,
} from "../__generated__/graphql";
import { DeleteExpenseButton } from "../ExpensePage/DeleteExpenseButton";
import { ClaimDialog } from "../ExpensesPage/ClaimDialog";
import { saveFailureText } from "../expenseText";
import { t } from "../i18n";

import { MileageScreen } from "./MileageScreen";
import { mileageInput, mileageValuesOf } from "./mileageValues";

type Props = {
  expense: ExpensePartsFragment & {
    mileage: NonNullable<ExpensePartsFragment["mileage"]>;
  };
};

/** A saved mileage journey: changed while it is not claimed, then deleted or claimed. */
export function MileageExpense({ expense }: Props) {
  const [dirty, setDirty] = useState(false);
  const [claiming, setClaiming] = useState(false);
  const [update, { loading, error, payloadError }] = usePayloadMutation(UpdateMileageDocument, {
    refetch: [MyExpensesDocument],
  });
  const notClaimed = expense.status === "NOT_CLAIMED";
  const initial = mileageValuesOf({ ...expense, spendDate: expense.spendDate ?? "" });

  return (
    <>
      <MileageScreen
        key={JSON.stringify(initial)}
        initial={initial}
        expenseId={expense.id}
        claimed={!notClaimed}
        locked={!notClaimed || !expense.access.canUpdate}
        claim={expense.claim}
        stored={expense.lines}
        storedTotal={expense.total}
        saving={loading}
        warnings={expense.warnings}
        failure={saveFailureText(payloadError) ?? error?.message}
        onDirtyChange={setDirty}
        onSave={async (values) => {
          try {
            await update({ variables: { input: { id: expense.id, ...mileageInput(values) } } });
            setDirty(false);
            toast(t("expense.saved"));
          } catch {
            // The form shows the failure.
          }
        }}
        actions={
          notClaimed && (
            <>
              {expense.access.canDelete && <DeleteExpenseButton expenseId={expense.id} />}
              <Button disabled={dirty || expense.total === null} onClick={() => setClaiming(true)}>
                {t("expenses.claim")}
              </Button>
            </>
          )
        }
      />
      {claiming && expense.total && (
        <ClaimDialog
          expenseIds={[expense.id]}
          total={expense.total}
          onClose={() => setClaiming(false)}
        />
      )}
    </>
  );
}
