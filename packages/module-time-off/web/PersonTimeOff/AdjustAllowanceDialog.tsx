import { useId, useState } from "react";
import { toast } from "sonner";
import { PayloadFailure, usePayloadMutation } from "@getbroccoli/web-sdk/data";
import { formatDays } from "@getbroccoli/web-sdk/format";
import { DialogDescription, Input } from "@getbroccoli/web-sdk/ui";

import { AdjustAllowanceDocument, AllowanceHistoryDocument } from "../__generated__/graphql";
import { t } from "../i18n";

import { adjustLabel, parseAdjustment } from "./allowanceHistoryText";
import { BalanceDialog } from "./BalanceDialog";
import { newRequestId } from "./newRequestId";

type Props = {
  allowanceId: string;
  /** The person's first name, and whether the reader is that person. */
  person: { firstName: string; isReader: boolean };
  /** The card's type name and leave year. */
  typeName: string;
  period: string;
  remaining: number;
  onClose: () => void;
};

/** Adds days to or takes days from a balance, with a comment the person and their managers read. */
export function AdjustAllowanceDialog({
  allowanceId,
  person,
  typeName,
  period,
  remaining,
  onClose,
}: Props) {
  const [daysText, setDaysText] = useState("");
  const [comment, setComment] = useState("");
  // One per adjustment meant, so trying again after a lost answer adds nothing twice.
  const [requestId] = useState(newRequestId);
  const daysId = useId();
  // The payload updates the card's figures in the cache; only the history needs the server.
  const [adjust, { loading, payloadError }] = usePayloadMutation(AdjustAllowanceDocument, {
    refetch: [AllowanceHistoryDocument],
  });
  const days = parseAdjustment(daysText);

  const save = async () => {
    const adjusted = await adjust({
      variables: { input: { allowanceId, amount: days!, comment: comment.trim(), requestId } },
    }).catch((error: unknown) => {
      // A refusal shows in the dialog; anything else may work on a second try.
      if (!(error instanceof PayloadFailure)) toast.error(t("people.panel.timeOff.adjust.failed"));
      return null;
    });
    if (!adjusted) {
      return;
    }
    toast(t("people.panel.timeOff.adjust.done", { name: person.firstName, type: typeName }));
    onClose();
  };

  return (
    <BalanceDialog
      title={t("people.panel.timeOff.adjust.title", {
        name: person.firstName,
        type: typeName,
        period,
      })}
      person={person}
      comment={comment}
      onCommentChange={setComment}
      refusal={payloadError}
      saving={loading}
      canSave={days !== null}
      saveLabel={days === null ? t("people.panel.timeOff.adjust.save") : adjustLabel(days)}
      onSave={() => void save()}
      onClose={onClose}
    >
      <div className="flex flex-col gap-2">
        <label htmlFor={daysId} className="text-[13px] font-medium text-muted-foreground">
          {t("people.panel.timeOff.adjust.days")}
        </label>
        <Input
          id={daysId}
          disabled={loading}
          inputMode="decimal"
          value={daysText}
          aria-describedby={`${daysId}-hint`}
          onChange={(event) => setDaysText(event.target.value)}
        />
        <DialogDescription id={`${daysId}-hint`} className="text-xs">
          {days !== null
            ? t("people.panel.timeOff.adjust.preview", {
                before: formatDays(remaining),
                after: formatDays(remaining + days),
              })
            : daysText.trim() === ""
              ? t("people.panel.timeOff.adjust.daysHint")
              : t("people.panel.timeOff.adjust.daysInvalid")}
        </DialogDescription>
      </div>
    </BalanceDialog>
  );
}
