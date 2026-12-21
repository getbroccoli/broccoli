import { usePayloadMutation, useQuery } from "@getbroccoli/web-sdk/data";
import { RecordAttachments, useRecordAttachments } from "@getbroccoli/web-sdk/records";
import { useParams } from "@getbroccoli/web-sdk/router";
import { companyToday } from "@getbroccoli/web-sdk/terms";
import { Skeleton } from "@getbroccoli/web-sdk/ui";
import { useState } from "react";
import { toast } from "sonner";

import {
  ExpenseDocument,
  ExpenseFormDocument,
  type ExpensePartsFragment,
  MyExpensesDocument,
  SyncReceiptDocument,
  UpdateExpenseDocument,
} from "../__generated__/graphql";
import { expenseDay, RECEIPT_POLL_MS, saveFailureText } from "../expenseText";
import { t } from "../i18n";
import { MileageExpense } from "../MileagePage/MileageExpense";
import { PerDiemExpense } from "../PerDiemPage/PerDiemExpense";

import { WarningChips } from "../WarningChips";

import { ClaimLink } from "./ClaimLink";
import { ExpenseActions } from "./ExpenseActions";
import { ExpenseEditor } from "./ExpenseEditor";
import { ExpenseLayout } from "./ExpenseLayout";
import { ReceiptDrop } from "./ReceiptDrop";
import { ReceiptPreview, useFocusedReceiptField } from "./ReceiptPreview";
import { inputOf, valuesOf } from "./expenseValues";
import { useReceiptSync } from "./useReceiptSync";

/** One of the person's expenses: its receipts and fields; changed, deleted or claimed while not claimed or rejected. */
export function ExpensePage() {
  const { expenseId }: { expenseId: string } = useParams({
    from: "/_authenticated/expenses/$expenseId",
  });
  const [poll, setPoll] = useState(false);
  const { data, loading } = useQuery(ExpenseDocument, {
    variables: { id: expenseId },
    pollInterval: poll ? RECEIPT_POLL_MS : 0,
  });
  const reading = data?.expense?.readingReceipt ?? false;
  if (reading !== poll) setPoll(reading);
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
  if (expense.kind === "PER_DIEM") {
    return expense.perDiem ? (
      <PerDiemExpense expense={{ ...expense, perDiem: expense.perDiem }} />
    ) : (
      <p className="text-sm text-muted-foreground">{t("expense.notFound")}</p>
    );
  }
  return <ExpenseView key={expense.id} expense={expense} />;
}

function ExpenseView({ expense }: { expense: ExpensePartsFragment }) {
  const form = useQuery(ExpenseFormDocument, { fetchPolicy: "cache-first" });
  const [dirty, setDirty] = useState(false);
  const [byHand, setByHand] = useState(false);
  const [update, { loading, error, payloadError }] = usePayloadMutation(UpdateExpenseDocument, {
    refetch: [MyExpensesDocument],
  });
  const [sync, { loading: readingFile }] = usePayloadMutation(SyncReceiptDocument, {
    refetch: [ExpenseDocument, MyExpensesDocument],
  });
  const files = useRecordAttachments("expenses.Expense", expense.id);
  const { focused, onFocusCapture } = useFocusedReceiptField();
  const claimable = expense.status === "NOT_CLAIMED" || expense.status === "REJECTED";
  const date = expenseDay(expense.spendDate, expense.createdAt);
  const initial = valuesOf(expense, companyToday(), form.data?.expenseCurrency ?? "");
  const scanning = form.data?.expenseReceiptReading === true;
  const showDrop =
    scanning && claimable && (expense.readingReceipt || (emptyReceipt(expense) && !byHand));
  const title =
    expense.merchant ?? (expense.readingReceipt ? t("expense.readingReceipt") : t("expense.new"));
  useReceiptSync(expense.id, (call) =>
    sync({ variables: { input: { expenseId: expense.id, ...call } } }),
  );

  return (
    <ExpenseLayout
      title={title}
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
          <ExpenseActions expense={expense} claimBlocked={dirty || expense.readingReceipt} />
        )
      }
      attachments={
        <div className="flex flex-col gap-4">
          {showDrop && (
            <ReceiptDrop
              reading={expense.readingReceipt}
              busy={readingFile}
              onFile={(file) => void attachReceipt(file, expense.id, files.upload, sync)}
              onSkip={() => setByHand(true)}
            />
          )}
          {expense.receiptHighlights.length > 0 && (
            <ReceiptPreview
              expenseId={expense.id}
              highlights={expense.receiptHighlights}
              focused={focused}
            />
          )}
          <RecordAttachments recordType="expenses.Expense" recordId={expense.id} />
        </div>
      }
    >
      {expense.warnings.length > 0 && (
        <div className="mb-6">
          <WarningChips warnings={expense.warnings} />
        </div>
      )}
      <div onFocusCapture={onFocusCapture}>
        <ExpenseEditor
          initial={initial}
          marks={expense.filledFromReceipt}
          receiptTotal={expense.receiptTotal}
          locked={!claimable || !expense.access.canUpdate}
          saving={loading}
          failure={saveFailureText(payloadError) ?? error?.message}
          onDirtyChange={setDirty}
          onSave={async (values) => {
            await update({ variables: { input: { id: expense.id, ...inputOf(values) } } });
            setDirty(false);
            toast(t("expense.saved"));
          }}
        />
      </div>
    </ExpenseLayout>
  );
}

function emptyReceipt(expense: ExpensePartsFragment): boolean {
  return (
    expense.merchant === null &&
    expense.spendDate === null &&
    expense.total === null &&
    expense.lines.length === 0
  );
}

async function attachReceipt(
  file: File,
  expenseId: string,
  upload: ((file: File) => Promise<{ id: string } | { refusal: string }>) | undefined,
  sync: (options: {
    variables: { input: { expenseId: string; attachmentId: string; removed: boolean } };
  }) => Promise<unknown>,
) {
  if (!upload) {
    toast(t("expenses.scanFailed"));
    return;
  }
  const outcome = await upload(file);
  if ("refusal" in outcome) {
    toast(t("expenses.scanFailed"));
    return;
  }
  try {
    await sync({ variables: { input: { expenseId, attachmentId: outcome.id, removed: false } } });
  } catch {
    toast(t("expenses.scanFailed"));
  }
}
