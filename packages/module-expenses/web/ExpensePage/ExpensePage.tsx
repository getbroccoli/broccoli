import { usePayloadMutation, useQuery } from "@getbroccoli/web-sdk/data";
import { useViewer } from "@getbroccoli/web-sdk/people";
import { RecordAttachments, useRecordAttachments } from "@getbroccoli/web-sdk/records";
import { useParams } from "@getbroccoli/web-sdk/router";
import { companyToday } from "@getbroccoli/web-sdk/terms";
import { DiscardPrompt, Skeleton } from "@getbroccoli/web-sdk/ui";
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
import { BackLink } from "../BackLink";
import { RECEIPT_POLL_MS } from "../expenseText";
import { failureText } from "../failureText";
import { t } from "../i18n";
import { MileageExpense } from "../MileagePage/MileageExpense";
import { PerDiemExpense } from "../PerDiemPage/PerDiemExpense";

import { NotFound } from "../NotFound";
import { loadFailedNotice } from "../tableNotes";
import { useClosedPageFailure } from "../useClosedPageFailure";
import { SameReceiptChips } from "../SameReceiptChips";
import { WarningChips } from "../WarningChips";

import { ExpenseActions } from "./ExpenseActions";
import { ExpenseClaimState } from "./ExpenseClaimState";
import { ExpenseEditor } from "./ExpenseEditor";
import { ExpenseLayout } from "./ExpenseLayout";
import { isClaimable, lockedReason } from "./lockedReason";
import { ReceiptDrop } from "./ReceiptDrop";
import { previewable, ReceiptPreview, useFocusedReceiptField } from "./ReceiptPreview";
import { ReceiptReadNotice } from "./ReceiptReadNotice";
import { hasNoDetails, inputOf, valuesOf } from "./expenseValues";
import { useReceiptSync } from "./useReceiptSync";

/** One of the person's expenses: its receipts and fields; changed, deleted or claimed while not claimed or rejected. */
export function ExpensePage() {
  const { expenseId }: { expenseId: string } = useParams({
    from: "/_authenticated/expenses/$expenseId",
  });
  const [poll, setPoll] = useState(false);
  const { data, loading, error, refetch } = useQuery(ExpenseDocument, {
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
      (loadFailedNotice(error, refetch) ?? <NotFound text={t("expense.notFound")} />)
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
  const reportIfClosed = useClosedPageFailure();
  const [byHand, setByHand] = useState(false);
  const [update, { loading, error, payloadError }] = usePayloadMutation(UpdateExpenseDocument, {
    refetch: [MyExpensesDocument],
  });
  const [sync, { loading: readingFile }] = usePayloadMutation(SyncReceiptDocument, {
    refetch: [ExpenseDocument, MyExpensesDocument],
  });
  const files = useRecordAttachments("expenses.Expense", expense.id);
  const { focused, onFocusCapture, boxFields, setBoxFields } = useFocusedReceiptField();
  const claimable = isClaimable(expense);
  const viewer = useViewer();
  const initial = valuesOf(expense, companyToday(), expense.currency);
  const scanning = form.data?.expenseReceiptReading === true;
  const showDrop =
    scanning && claimable && (expense.readingReceipt || (hasNoDetails(expense) && !byHand));
  const title =
    expense.merchant ?? (expense.readingReceipt ? t("expense.readingReceipt") : t("expense.new"));
  // The fields show these two beside the total they are about.
  const chips = expense.warnings.filter(
    ({ code }) => code !== "CUT_TO_LIMIT" && code !== "RECEIPT_TOTAL_DIFFERS",
  );
  useReceiptSync(expense.id, claimable, (call) =>
    sync({ variables: { input: { expenseId: expense.id, ...call } } }),
  );

  return (
    <ExpenseLayout
      back={<BackLink kind="expenses" employeeId={expense.employeeId} />}
      title={title}
      subtitle={<ExpenseClaimState expense={expense} />}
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
          {(expense.receiptHighlights.length > 0 || files.attachments.some(previewable)) && (
            <ReceiptPreview
              expenseId={expense.id}
              highlights={expense.receiptHighlights}
              focused={focused}
              boxFields={boxFields}
            />
          )}
          <RecordAttachments recordType="expenses.Expense" recordId={expense.id} />
        </div>
      }
    >
      <DiscardPrompt unsaved={dirty} saving={loading} />
      <ReceiptReadNotice expense={expense} className="mb-6" />
      {(chips.length > 0 || expense.sameReceipts.length > 0) && (
        <div className="mb-6">
          <WarningChips warnings={chips} />
          <SameReceiptChips sameReceipts={expense.sameReceipts} />
        </div>
      )}
      <div onFocusCapture={onFocusCapture}>
        <ExpenseEditor
          initial={initial}
          currency={expense.currency}
          marks={expense.filledFromReceipt}
          receiptTotal={expense.receiptTotal}
          warnings={expense.warnings}
          lockedReason={lockedReason(expense, viewer.employee?.id)}
          saving={loading}
          failure={failureText({ payloadError, error })}
          onDirtyChange={setDirty}
          onBoxFieldsChange={setBoxFields}
          onSave={async (values) => {
            try {
              await update({ variables: { input: { id: expense.id, ...inputOf(values) } } });
            } catch (failure) {
              reportIfClosed(failure);
              throw failure;
            }
            setDirty(false);
            toast(t("expense.saved"));
          }}
        />
      </div>
    </ExpenseLayout>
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
