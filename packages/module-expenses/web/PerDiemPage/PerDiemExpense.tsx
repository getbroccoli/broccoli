import { usePayloadMutation } from "@getbroccoli/web-sdk/data";
import { useState } from "react";
import { toast } from "sonner";

import {
  type ExpensePartsFragment,
  MyExpensesDocument,
  UpdatePerDiemDocument,
} from "../__generated__/graphql";
import { ExpenseActions } from "../ExpensePage/ExpenseActions";
import { ExpenseClaimState } from "../ExpensePage/ExpenseClaimState";
import { ExpenseLayoutHeader } from "../ExpensePage/ExpenseLayout";
import { invalidPerDiemTimes, saveFailureText } from "../expenseText";
import { t } from "../i18n";
import { WarningChips } from "../WarningChips";

import { PerDiemForm } from "./PerDiemForm";
import { perDiemInput, perDiemValuesOf } from "./perDiemValues";

type Props = {
  expense: ExpensePartsFragment & { perDiem: NonNullable<ExpensePartsFragment["perDiem"]> };
};

/** A saved per diem trip: changed while it is not claimed, then deleted or claimed. */
export function PerDiemExpense({ expense }: Props) {
  const [dirty, setDirty] = useState(false);
  const [update, { loading, error, payloadError }] = usePayloadMutation(UpdatePerDiemDocument, {
    refetch: [MyExpensesDocument],
  });
  const claimable = expense.status === "NOT_CLAIMED" || expense.status === "REJECTED";
  const initial = perDiemValuesOf(expense);

  return (
    <>
      <ExpenseLayoutHeader
        title={expense.description ?? t("perDiem.new")}
        subtitle={
          <>
            {expense.description && `${t("perDiem.new")} · `}
            <ExpenseClaimState expense={expense} />
          </>
        }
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
        stored={{ lines: expense.lines, total: expense.total }}
        locked={!claimable || !expense.access.canUpdate}
        saving={loading}
        failure={saveFailureText(payloadError) ?? error?.message}
        invalidTimes={invalidPerDiemTimes(payloadError)}
        onDirtyChange={setDirty}
        onSave={async (values) => {
          const input = perDiemInput(values);
          try {
            await update({ variables: { input: { id: expense.id, ...input } } });
            setDirty(false);
            toast(t("expense.saved"));
          } catch {
            // The form shows the failure.
          }
        }}
      />
    </>
  );
}
