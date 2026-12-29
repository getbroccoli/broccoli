import { useCache, usePayloadMutation } from "@getbroccoli/web-sdk/data";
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

import { WithdrawExpenseClaimDocument } from "../__generated__/graphql";
import { forgetExpenseLists } from "../cache";
import { failureText } from "../failureText";
import { t } from "../i18n";

/** Withdraws a submitted claim once confirmed; its expenses go back to not claimed. */
export function WithdrawClaimButton({ claimId }: { claimId: string }) {
  const cache = useCache();
  const [open, setOpen] = useState(false);
  const [withdraw, { loading, error, payloadError }] = usePayloadMutation(
    WithdrawExpenseClaimDocument,
  );
  const failure = failureText({ payloadError, error });

  const confirm = async () => {
    try {
      await withdraw({ variables: { input: { claimId } } });
      forgetExpenseLists(cache, "approval");
      toast(t("claim.withdrawn"));
      setOpen(false);
    } catch {
      // The dialog shows the failure.
    }
  };

  return (
    <>
      <Button variant="outline" onClick={() => setOpen(true)}>
        {t("claim.withdraw")}
      </Button>
      <AlertDialog open={open} onOpenChange={(next) => !loading && setOpen(next)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>{t("claim.withdrawTitle")}</AlertDialogTitle>
            <AlertDialogDescription>{t("claim.withdrawHint")}</AlertDialogDescription>
          </AlertDialogHeader>
          {failure && (
            <p role="alert" className="text-sm text-destructive">
              {t("claim.withdrawFailed", { message: failure })}
            </p>
          )}
          <AlertDialogFooter>
            <AlertDialogCancel disabled={loading}>{t("claim.withdrawCancel")}</AlertDialogCancel>
            <AlertDialogAction disabled={loading} onClick={() => void confirm()}>
              {t("claim.withdraw")}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  );
}
