import { usePayloadMutation, useQuery } from "@getbroccoli/web-sdk/data";
import { companyToday } from "@getbroccoli/web-sdk/terms";
import {
  Button,
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  Skeleton,
} from "@getbroccoli/web-sdk/ui";
import { useViewer } from "@getbroccoli/web-sdk/people";
import { useRecordAttachments } from "@getbroccoli/web-sdk/records";
import { File as FileIcon } from "@phosphor-icons/react";
import { type DragEvent, useCallback, useRef, useState } from "react";

import {
  CreateExpenseDocument,
  DeleteExpenseDocument,
  ExpenseDocument,
  ExpenseFormDocument,
  MyExpensesDocument,
  UpdateExpenseDocument,
} from "../__generated__/graphql";
import { ExpenseEditor } from "../ExpensePage/ExpenseEditor";
import { inputOf, newValues, valuesOf } from "../ExpensePage/expenseValues";
import { lockedReason } from "../ExpensePage/lockedReason";
import { ReceiptPreview, useFocusedReceiptField } from "../ExpensePage/ReceiptPreview";
import { ReceiptReadNotice } from "../ExpensePage/ReceiptReadNotice";
import { RECEIPT_POLL_MS } from "../expenseText";
import { failureText } from "../failureText";
import { t } from "../i18n";
import { RECEIPT_TYPES } from "../receiptUpload";

import { NewExpenseDialog, PHONE_SHEET } from "./NewExpenseDialog";
import { ReadingNote } from "./ReadingNote";

type Props = {
  /** Turns dropped files into drafts, one per file, and gives the draft ids. */
  scan: (files: readonly File[]) => Promise<string[]>;
  onClose: () => void;
};

/** New expense from a receipt: drop it to start a draft, or enter one by hand. */
export function ReceiptDialog({ scan, onClose }: Props) {
  const [step, setStep] = useState<"drop" | "hand" | { expenseId: string }>("drop");
  const [busy, setBusy] = useState(false);

  const take = async (files: readonly File[]) => {
    if (files.length === 0 || busy) return;
    setBusy(true);
    const drafts = await scan(files);
    setBusy(false);
    if (files.length === 1 && drafts[0]) setStep({ expenseId: drafts[0] });
    else if (drafts.length > 0) onClose();
  };

  if (step === "hand") return <HandEntry onBack={() => setStep("drop")} onClose={onClose} />;
  if (step !== "drop") return <ReceiptDetails expenseId={step.expenseId} onClose={onClose} />;
  return (
    <Dialog open onOpenChange={(open) => !open && !busy && onClose()}>
      <DialogContent size="m" closeLabel={t("newExpense.close")} className={PHONE_SHEET}>
        <DialogHeader>
          <DialogTitle>{t("newExpense.title")}</DialogTitle>
        </DialogHeader>
        <DropZone busy={busy} onFiles={(files) => void take(files)} />
        <Button
          type="button"
          variant="link"
          className="w-fit px-0"
          disabled={busy}
          onClick={() => setStep("hand")}
        >
          {t("newExpense.byHand")}
        </Button>
        <DialogFooter>
          <Button type="button" variant="ghost" disabled={busy} onClick={onClose}>
            {t("newExpense.cancel")}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function DropZone({ busy, onFiles }: { busy: boolean; onFiles: (files: File[]) => void }) {
  const input = useRef<HTMLInputElement>(null);
  const [dragging, setDragging] = useState(false);
  return (
    <div
      onDragOver={(event: DragEvent) => {
        event.preventDefault();
        setDragging(true);
      }}
      onDragLeave={() => setDragging(false)}
      onDrop={(event: DragEvent) => {
        event.preventDefault();
        setDragging(false);
        onFiles([...event.dataTransfer.files]);
      }}
      className={`flex flex-col items-center gap-3 rounded-xl border border-dashed px-6 py-12 text-center ${dragging ? "border-foreground bg-muted/60" : "border-border bg-muted/40"}`}
    >
      <input
        ref={input}
        type="file"
        multiple
        accept={RECEIPT_TYPES}
        className="sr-only"
        aria-label={t("expense.chooseFile")}
        onChange={(event) => {
          onFiles([...(event.target.files ?? [])]);
          event.target.value = "";
        }}
      />
      <p className="text-[15px] font-medium">
        {busy ? (
          t("newExpense.uploading")
        ) : (
          <>
            <span className="pointer-coarse:hidden">{t("newExpense.dropTitle")}</span>
            <span className="hidden pointer-coarse:inline">{t("newExpense.addTitle")}</span>
          </>
        )}
      </p>
      <p className="text-sm text-muted-foreground">{t("newExpense.dropHint")}</p>
      <Button
        type="button"
        size="sm"
        variant="outline"
        disabled={busy}
        onClick={() => input.current?.click()}
      >
        {t("expense.chooseFile")}
      </Button>
    </div>
  );
}

/** What the fields tell the footer about Claim now. */
function useClaimState() {
  const [state, setState] = useState<{ priced: boolean; blockText: string | null }>({
    priced: true,
    blockText: null,
  });
  const onClaimChange = useCallback(
    (priced: boolean, blockText: string | null) => setState({ priced, blockText }),
    [],
  );
  return { ...state, onClaimChange };
}

/** An expense typed in without a receipt; nothing is stored until it is saved or closed. */
function HandEntry({ onBack, onClose }: { onBack: () => void; onClose: () => void }) {
  const [changed, setChanged] = useState(false);
  const { priced, blockText, onClaimChange } = useClaimState();
  const [initial] = useState(() => newValues(companyToday()));
  const [create, { loading, error, payloadError }] = usePayloadMutation(CreateExpenseDocument, {
    refetch: [MyExpensesDocument],
  });
  return (
    <NewExpenseDialog
      title={t("newExpense.title")}
      wide={false}
      drafted={false}
      changed={changed}
      note={changed ? t("newExpense.closeKeeps") : t("newExpense.nothingSaved")}
      saving={loading}
      claimBlocked={!priced}
      claimBlockText={blockText}
      onBack={onBack}
      onClose={onClose}
    >
      {({ formId, save }) => (
        <ExpenseEditor
          formId={formId}
          initial={initial}
          saving={loading}
          failure={failureText({ payloadError, error })}
          onDirtyChange={setChanged}
          onClaimChange={onClaimChange}
          onSave={(values) =>
            save(async () => (await create({ variables: { input: inputOf(values) } })).expense)
          }
        />
      )}
    </NewExpenseDialog>
  );
}

/** The draft a dropped receipt made: its receipt beside its fields, filling in as it is read. */
function ReceiptDetails({ expenseId, onClose }: { expenseId: string; onClose: () => void }) {
  const form = useQuery(ExpenseFormDocument, { fetchPolicy: "cache-first" });
  const viewer = useViewer();
  const [poll, setPoll] = useState(true);
  const { data, error: loadError } = useQuery(ExpenseDocument, {
    variables: { id: expenseId },
    pollInterval: poll ? RECEIPT_POLL_MS : 0,
  });
  const expense = data?.expense;
  const reading = expense?.readingReceipt ?? true;
  const gone = data?.expense === null;
  // A read that fails after a load keeps what it had, so keep polling: the next one may succeed.
  const failed =
    (loadError !== undefined && !expense) || (form.error !== undefined && !form.data) || gone;
  // Polling stops once the read is done, and when nothing loaded or the draft is gone.
  const polling = reading && !failed;
  if (polling !== poll) setPoll(polling);
  const [changed, setChanged] = useState(false);
  const { priced, blockText, onClaimChange } = useClaimState();
  const { focused, onFocusCapture, boxFields, setBoxFields } = useFocusedReceiptField();
  const [update, { loading, error, payloadError }] = usePayloadMutation(UpdateExpenseDocument, {
    refetch: [MyExpensesDocument],
  });
  const [remove, removing] = usePayloadMutation(DeleteExpenseDocument, {
    refetch: [MyExpensesDocument],
  });

  return (
    <NewExpenseDialog
      title={t("newExpense.title")}
      wide
      drafted
      changed={changed && !gone}
      note={t("newExpense.draftNote")}
      saving={loading || removing.loading}
      claimBlocked={reading || !expense || !priced}
      claimBlockText={reading ? null : blockText}
      onDiscard={
        gone
          ? undefined
          : async () => {
              await remove({ variables: { input: { id: expenseId } } });
            }
      }
      onClose={onClose}
    >
      {({ formId, save }) => (
        <div className="grid min-w-0 gap-6 md:grid-cols-[minmax(0,1fr)_minmax(0,1.15fr)]">
          <div className="empty:hidden md:col-span-2">
            {expense?.readingReceipt && !failed && <ReadingNote />}
            {expense && <ReceiptReadNotice expense={expense} />}
          </div>
          <div className="flex min-w-0 flex-col gap-3 md:sticky md:top-14 md:self-start">
            <ReceiptPreview
              expenseId={expenseId}
              highlights={expense?.receiptHighlights ?? []}
              focused={focused}
              boxFields={boxFields}
            />
            <ReceiptFile expenseId={expenseId} />
          </div>
          <div className="flex min-w-0 flex-col gap-4" onFocusCapture={onFocusCapture}>
            {expense && form.data ? (
              <ExpenseEditor
                formId={formId}
                initial={valuesOf(expense, companyToday(), expense.currency)}
                currency={expense.currency}
                marks={expense.filledFromReceipt}
                receiptTotal={expense.receiptTotal}
                warnings={expense.warnings}
                waiting={expense.unconverted !== null}
                lockedReason={lockedReason(expense, viewer.employee?.id)}
                saving={loading}
                failure={failureText({ payloadError, error })}
                onDirtyChange={setChanged}
                onClaimChange={onClaimChange}
                onBoxFieldsChange={setBoxFields}
                onSave={(values) =>
                  save(async () => {
                    const input = { id: expenseId, ...inputOf(values) };
                    return (await update({ variables: { input } })).expense;
                  })
                }
              />
            ) : failed ? (
              <p role="alert" className="text-sm text-destructive">
                {gone ? t("expense.notFound") : t("expenses.loadFailed")}
              </p>
            ) : (
              <Skeleton className="h-[320px] rounded-xl" />
            )}
          </div>
        </div>
      )}
    </NewExpenseDialog>
  );
}

/** The name of each file dropped on the draft, under its preview. */
function ReceiptFile({ expenseId }: { expenseId: string }) {
  const { attachments } = useRecordAttachments("expenses.Expense", expenseId);
  return attachments.map(({ id, name }) => (
    <p key={id} className="flex min-w-0 items-center gap-2 text-sm text-muted-foreground">
      <FileIcon aria-hidden className="size-4 shrink-0" />
      <span className="truncate">{name}</span>
    </p>
  ));
}
