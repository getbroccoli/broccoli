import { usePayloadMutation, useQuery } from "@getbroccoli/web-sdk/data";
import { useViewer } from "@getbroccoli/web-sdk/people";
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
  SyncReceiptDocument,
  UpdateExpenseDocument,
} from "../__generated__/graphql";
import { BackLink } from "../BackLink";
import { RECEIPT_POLL_MS } from "../expenseText";
import { FieldProblems } from "../fieldProblem";
import { t } from "../i18n";
import { MileageExpense } from "../MileagePage/MileageExpense";
import { PerDiemExpense } from "../PerDiemPage/PerDiemExpense";

import { NotFound } from "../NotFound";
import { loadFailedNotice } from "../tableNotes";
import { SameReceiptChips } from "../SameReceiptChips";
import { SaveNote } from "../SaveNote";
import { UnsavedPrompt } from "../UnsavedPrompt";
import { useAutosave } from "../useAutosave";
import { WarningChips } from "../WarningChips";

import { ExpenseActions } from "./ExpenseActions";
import { ExpenseClaimState } from "./ExpenseClaimState";
import { ExpenseFields, limitCutText } from "./ExpenseFields";
import { ExpenseLayout } from "./ExpenseLayout";
import { isClaimable, lockedReason } from "./lockedReason";
import { receiptAutosave } from "./receiptAutosave";
import { ReceiptDrop } from "./ReceiptDrop";
import { receiptBoxFieldsHeld } from "./receiptMarks";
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
      <MileageExpense key={expense.id} expense={{ ...expense, mileage: expense.mileage }} />
    ) : (
      <p className="text-sm text-muted-foreground">{t("expense.notFound")}</p>
    );
  }
  if (expense.kind === "PER_DIEM") {
    return expense.perDiem ? (
      <PerDiemExpense key={expense.id} expense={{ ...expense, perDiem: expense.perDiem }} />
    ) : (
      <p className="text-sm text-muted-foreground">{t("expense.notFound")}</p>
    );
  }
  return <ExpenseView key={expense.id} expense={expense} />;
}

function ExpenseView({ expense }: { expense: ExpensePartsFragment }) {
  const form = useQuery(ExpenseFormDocument, { fetchPolicy: "cache-first" });
  const [byHand, setByHand] = useState(false);
  const [update] = usePayloadMutation(UpdateExpenseDocument);
  const [sync, { loading: readingFile }] = usePayloadMutation(SyncReceiptDocument, {
    refetch: [ExpenseDocument],
  });
  const files = useRecordAttachments("expenses.Expense", expense.id);
  const { focused, onFocusCapture } = useFocusedReceiptField();
  const claimable = isClaimable(expense);
  const locked = lockedReason(expense, useViewer().employee?.id);
  const autosave = useAutosave({
    stored: valuesOf(expense, "", expense.currency),
    expense,
    rules: receiptAutosave(expense.currency, companyToday()),
    locked: !!locked,
    save: async (values) => {
      const input = { id: expense.id, ...inputOf(values) };
      const { expense: saved } = await update({ variables: { input } });
      return saved ? valuesOf(saved, "", saved.currency) : values;
    },
  });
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
      note={!locked && <SaveNote save={autosave} />}
      actions={
        claimable && (
          <ExpenseActions
            expense={expense}
            claimBlocked={autosave.unsaved || expense.readingReceipt}
          />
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
              boxFields={receiptBoxFieldsHeld(
                autosave.stored,
                autosave.values,
                expense.filledFromReceipt,
              )}
            />
          )}
          <RecordAttachments recordType="expenses.Expense" recordId={expense.id} />
        </div>
      }
    >
      <UnsavedPrompt save={autosave} />
      <ReceiptReadNotice expense={expense} className="mb-6" />
      {(chips.length > 0 || expense.sameReceipts.length > 0) && (
        <div className="mb-6">
          <WarningChips warnings={chips} />
          <SameReceiptChips sameReceipts={expense.sameReceipts} />
        </div>
      )}
      {form.data ? (
        <div onFocusCapture={onFocusCapture} className="**:scroll-mt-12" {...autosave.fieldEvents}>
          <FieldProblems value={autosave.problems}>
            <ExpenseFields
              values={autosave.values}
              baseline={autosave.stored}
              marks={expense.filledFromReceipt}
              receiptTotal={expense.receiptTotal}
              limitCut={autosave.unsaved ? null : limitCutText(expense.warnings)}
              onChange={autosave.change}
              categories={form.data.expenseCategories}
              currency={expense.currency}
              locked={!!locked}
              showVat={form.data.expenseSettings.vatRegistered}
            />
          </FieldProblems>
          {locked && <p className="mt-4 text-sm text-muted-foreground">{locked}</p>}
        </div>
      ) : (
        <Skeleton className="h-[320px] rounded-xl" />
      )}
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
