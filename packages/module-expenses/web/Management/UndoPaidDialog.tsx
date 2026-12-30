import { useCache, usePayloadMutation } from "@getbroccoli/web-sdk/data";
import { useReadRecordListsAgain } from "@getbroccoli/web-sdk/records";
import { Input, Label } from "@getbroccoli/web-sdk/ui";
import { type FormEvent, useState } from "react";
import { toast } from "sonner";

import { UndoClaimPaidDocument } from "../__generated__/graphql";
import { forgetExpenseLists } from "../cache";
import { failureText } from "../failureText";
import { t } from "../i18n";
import { dialogActions, ManagementDialog } from "./actionDialog";

type Props = {
  claimId: string;
  title: string;
  employeeName: string;
  onClose: () => void;
};

/** Puts a paid claim back to To pay and emails its employee the reason. */
export function UndoPaidDialog({ claimId, title, employeeName, onClose }: Props) {
  const [reason, setReason] = useState("");
  const cache = useCache();
  const readListsAgain = useReadRecordListsAgain();
  const [undo, { loading, error, payloadError }] = usePayloadMutation(UndoClaimPaidDocument);
  const failure = failureText({ payloadError, error });

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    try {
      await undo({ variables: { input: { claimId, reason } } });
      forgetExpenseLists(cache);
      readListsAgain();
      toast(t("management.undone"));
      onClose();
    } catch {
      // The dialog shows the failure.
    }
  };

  return (
    <ManagementDialog
      size="s"
      title={t("management.undoTitle", { claim: title })}
      loading={loading}
      onClose={onClose}
      onSubmit={submit}
    >
      <div className="flex flex-col gap-2">
        <Label htmlFor="undo-reason">{t("management.why")}</Label>
        <Input
          id="undo-reason"
          value={reason}
          maxLength={500}
          required
          aria-describedby="undo-hint"
          onChange={(event) => setReason(event.target.value)}
        />
        <p id="undo-hint" className="text-xs text-muted-foreground">
          {t("management.undoHint", { name: employeeName || t("management.column.employee") })}
        </p>
      </div>
      {dialogActions({
        failure,
        onClose,
        loading,
        disabled: loading || reason.trim() === "",
        label: t("management.undo"),
        destructive: true,
      })}
    </ManagementDialog>
  );
}
