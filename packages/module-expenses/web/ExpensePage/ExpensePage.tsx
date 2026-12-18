import { useQuery, usePayloadMutation } from "@getbroccoli/web-sdk/data";
import { weekdayDay } from "@getbroccoli/web-sdk/format";
import { RecordAttachments } from "@getbroccoli/web-sdk/records";
import { useParams } from "@getbroccoli/web-sdk/router";
import { Button, Skeleton } from "@getbroccoli/web-sdk/ui";
import { useState } from "react";
import { toast } from "sonner";

import {
  ExpenseDocument,
  type ExpensePartsFragment,
  MyExpensesDocument,
  UpdateExpenseDocument,
} from "../__generated__/graphql";
import { ClaimDialog } from "../ExpensesPage/ClaimDialog";
import { saveFailureText } from "../expenseText";
import { t } from "../i18n";
import { MileageExpense } from "../MileagePage/MileageExpense";

import { WarningChips } from "../WarningChips";

import { ClaimLink } from "./ClaimLink";
import { DeleteExpenseButton } from "./DeleteExpenseButton";
import { ExpenseEditor } from "./ExpenseEditor";
import { ExpenseLayout } from "./ExpenseLayout";
import { inputOf, valuesOf } from "./expenseValues";

/** One of the person's expenses: its receipts and fields; changed, deleted or claimed while not claimed or rejected. */
export function ExpensePage() {
  // Typed here, not by the app's router, so the module also checks on its own.
  const { expenseId }: { expenseId: string } = useParams({
    from: "/_authenticated/expenses/$expenseId",
  });
  const { data, loading } = useQuery(ExpenseDocument, {
    variables: { id: expenseId },
  });
  const expense = data?.expense;
  if (!expense) {
    return loading ? (
      <Skeleton className="h-[400px] rounded-xl" />
    ) : (
      <p className="text-sm text-muted-foreground">{t("expense.notFound")}</p>
    );
  }
  if (expense.kind === "MILEAGE") {
    return expense.mileage ? (
      <MileageExpense expense={{ ...expense, mileage: expense.mileage }} />
    ) : (
      <p className="text-sm text-muted-foreground">{t("expense.notFound")}</p>
    );
  }
  return <ExpenseView key={expense.id} expense={expense} />;
}

function ExpenseView({ expense }: { expense: ExpensePartsFragment }) {
  const [dirty, setDirty] = useState(false);
  const [claiming, setClaiming] = useState(false);
  const [update, { loading, error, payloadError }] = usePayloadMutation(UpdateExpenseDocument, {
    refetch: [MyExpensesDocument],
  });
  const claimable = expense.status === "NOT_CLAIMED" || expense.status === "REJECTED";
  const date = weekdayDay(expense.spendDate);
  const initial = valuesOf(expense);

  return (
    <ExpenseLayout
      title={expense.merchant ?? ""}
      subtitle={
        expense.claim ? (
          <>
            <ClaimLink claim={expense.claim} />
            {` · ${date}`}
          </>
        ) : expense.rejectedFromClaim ? (
          <>
            {t("expense.rejectedFrom")}
            <ClaimLink claim={expense.rejectedFromClaim} />
            {t("expense.rejectedFor", { reason: expense.decisionComment ?? "", date })}
          </>
        ) : (
          t("expense.notClaimed", { date })
        )
      }
      actions={
        claimable && (
          <>
            {expense.access.canDelete && <DeleteExpenseButton expenseId={expense.id} />}
            <Button disabled={dirty} onClick={() => setClaiming(true)}>
              {t("expenses.claim")}
            </Button>
          </>
        )
      }
      attachments={<RecordAttachments recordType="expenses.Expense" recordId={expense.id} />}
    >
      {expense.warnings.length > 0 && (
        <div className="mb-6">
          <WarningChips warnings={expense.warnings} />
        </div>
      )}
      <ExpenseEditor
        // A save brings the expense as stored, which the fields start from again.
        key={JSON.stringify(initial)}
        initial={initial}
        locked={!claimable || !expense.access.canUpdate}
        saving={loading}
        failure={saveFailureText(payloadError) ?? error?.message}
        onDirtyChange={setDirty}
        onSave={async (values) => {
          try {
            await update({ variables: { input: { id: expense.id, ...inputOf(values) } } });
            setDirty(false);
            toast(t("expense.saved"));
          } catch {
            // The form shows the failure.
          }
        }}
      />
      {claiming && (
        <ClaimDialog
          expenseIds={[expense.id]}
          total={expense.total}
          onClose={() => setClaiming(false)}
        />
      )}
    </ExpenseLayout>
  );
}
