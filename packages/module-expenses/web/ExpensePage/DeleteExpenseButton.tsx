import { usePayloadMutation } from "@getbroccoli/web-sdk/data";
import { useNavigate } from "@getbroccoli/web-sdk/router";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  Button,
} from "@getbroccoli/web-sdk/ui";
import { useState } from "react";
import { toast } from "sonner";

import { DeleteExpenseDocument, MyExpensesDocument } from "../__generated__/graphql";
import { failureText } from "../failureText";
import { t } from "../i18n";

/** Deletes a not-claimed expense with its receipts once confirmed, then goes back to the list. */
export function DeleteExpenseButton({ expenseId }: { expenseId: string }) {
  const navigate = useNavigate();
  const [open, setOpen] = useState(false);
  const [remove, { loading, error, payloadError }] = usePayloadMutation(DeleteExpenseDocument, {
    refetch: [MyExpensesDocument],
  });
  const failure = failureText({ payloadError, error });

  const confirm = async () => {
    try {
      await remove({ variables: { input: { id: expenseId } } });
      toast(t("expense.deleted"));
      // What was typed goes with the expense, so the page does not ask about it.
      void navigate({ to: "/expenses", ignoreBlocker: true });
    } catch {
      // The dialog shows the failure.
    }
  };

  return (
    <>
      <Button variant="ghost" onClick={() => setOpen(true)}>
        {t("expense.delete")}
      </Button>
      <AlertDialog open={open} onOpenChange={(next) => !loading && setOpen(next)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>{t("expense.deleteTitle")}</AlertDialogTitle>
            <AlertDialogDescription>{t("expense.deleteHint")}</AlertDialogDescription>
          </AlertDialogHeader>
          {failure && (
            <p role="alert" className="text-sm text-destructive">
              {failure}
            </p>
          )}
          <AlertDialogFooter>
            <AlertDialogCancel disabled={loading}>{t("expense.deleteCancel")}</AlertDialogCancel>
            <AlertDialogAction
              variant="destructive"
              disabled={loading}
              onClick={() => void confirm()}
            >
              {t("expense.delete")}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  );
}
