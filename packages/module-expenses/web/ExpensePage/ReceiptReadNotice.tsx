import { usePayloadMutation, useQuery } from "@getbroccoli/web-sdk/data";
import { useViewer } from "@getbroccoli/web-sdk/people";
import { useRecordAttachments } from "@getbroccoli/web-sdk/records";
import { Link } from "@getbroccoli/web-sdk/router";
import { Button, Notice } from "@getbroccoli/web-sdk/ui";

import {
  ExpenseFormDocument,
  type ExpensePartsFragment,
  SyncReceiptDocument,
} from "../__generated__/graphql";
import { failureText } from "../failureText";
import { t } from "../i18n";

import { isClaimable } from "./lockedReason";
import { hasNoDetails } from "./expenseValues";

type Props = { expense: ExpensePartsFragment; className?: string };

/** Says why a receipt filled nothing in: reading is not set up here, or it could not read this one. */
export function ReceiptReadNotice({ expense, className }: Props) {
  const form = useQuery(ExpenseFormDocument, { fetchPolicy: "cache-first" });
  const { attachments } = useRecordAttachments("expenses.Expense", expense.id);
  const managesWorkspace = useViewer().operations.includes("MANAGE_WORKSPACE");
  const [sync, { loading, error, payloadError }] = usePayloadMutation(SyncReceiptDocument, {
    // An admin may have switched reading off since; the notice then says so.
    refetch: [ExpenseFormDocument],
  });
  const receipt = attachments.at(-1);
  if (!form.data || !receipt || !isClaimable(expense) || expense.readingReceipt) return null;

  if (!form.data.expenseReceiptReading) {
    if (!hasNoDetails(expense)) return null;
    return (
      <Notice className={className}>
        {t(managesWorkspace ? "receiptRead.offAdmin" : "receiptRead.off")}{" "}
        {managesWorkspace && (
          <Link to="/settings/ai" className="font-medium underline underline-offset-4">
            {t("receiptRead.openSettings")}
          </Link>
        )}
      </Notice>
    );
  }
  if (!expense.receiptReadFoundNothing) return null;
  const readAgain = () =>
    sync({
      variables: { input: { expenseId: expense.id, attachmentId: receipt.id, removed: false } },
    }).catch(() => {
      // `usePayloadMutation` keeps the failure for display.
    });
  return (
    <Notice className={className}>
      <p>{t("receiptRead.foundNothing")}</p>
      <Button
        type="button"
        size="sm"
        variant="outline"
        className="mt-2"
        disabled={loading}
        onClick={() => void readAgain()}
      >
        {t("receiptRead.tryAgain")}
      </Button>
      {(error || payloadError) && (
        <p role="alert" className="mt-2 text-destructive">
          {failureText({ payloadError, error })}
        </p>
      )}
    </Notice>
  );
}
