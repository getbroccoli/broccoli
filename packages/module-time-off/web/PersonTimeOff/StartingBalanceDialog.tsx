import { useState } from "react";
import { toast } from "sonner";
import { formatDays } from "@getbroccoli/web-sdk/format";
import { companyToday } from "@getbroccoli/web-sdk/terms";
import { DialogDescription } from "@getbroccoli/web-sdk/ui";

import type { PersonTimeOff_EmployeeFragment } from "../__generated__/graphql";
import { t } from "../i18n";
import { BalanceDialog } from "./BalanceDialog";
import { newRequestId } from "./newRequestId";
import {
  startingBalanceChange,
  startingBalanceDates,
  type StartingBalanceDraft,
  type StartingBalanceKind,
} from "./startingBalance";
import { StartingBalanceFields } from "./StartingBalanceFields";
import { useStartingBalance } from "./useStartingBalance";

type Props = {
  allowanceId: string;
  type: NonNullable<PersonTimeOff_EmployeeFragment["timeOffTypes"]>[number];
  /** The person's first name, and whether the reader is that person. */
  person: { firstName: string; isReader: boolean };
  /** The choice the menu opened it with. */
  initialKind: StartingBalanceKind;
  onClose: () => void;
};

/** Sets the days brought from last year, or all the days left on a date. */
export function StartingBalanceDialog({ allowanceId, type, person, initialKind, onClose }: Props) {
  const [years] = useState(() => {
    const today = companyToday();
    return {
      CURRENT_LEAVE_YEAR: startingBalanceDates(type, "CURRENT_LEAVE_YEAR", today),
      NEXT_LEAVE_YEAR: startingBalanceDates(type, "NEXT_LEAVE_YEAR", today),
    };
  });
  const [draft, setDraft] = useState<StartingBalanceDraft>({
    kind: initialKind,
    leaveYear: "CURRENT_LEAVE_YEAR",
    days: "",
    useBy: years.CURRENT_LEAVE_YEAR.useBy,
    asOf: years.CURRENT_LEAVE_YEAR.asOf,
  });
  const [comment, setComment] = useState("");
  // One per change meant, so trying again after a lost answer changes nothing twice.
  const [requestId] = useState(newRequestId);
  const change = startingBalanceChange(allowanceId, draft);
  const { preview, previewFailed, save, saving, refusal } = useStartingBalance(change, requestId);

  const saveAndClose = async () => {
    if (await save(comment)) {
      toast(
        t("people.panel.timeOff.startingBalance.done", {
          name: person.firstName,
          type: type.timeOffType.name,
        }),
      );
      onClose();
    }
  };

  return (
    <BalanceDialog
      title={t("people.panel.timeOff.startingBalance.title", {
        name: person.firstName,
        type: type.timeOffType.name,
      })}
      person={person}
      comment={comment}
      onCommentChange={setComment}
      refusal={refusal}
      saving={saving}
      canSave={Boolean(preview)}
      saveLabel={t("people.panel.timeOff.startingBalance.save")}
      onSave={() => void saveAndClose()}
      onClose={onClose}
    >
      <StartingBalanceFields draft={draft} years={years} onChange={setDraft} />
      <DialogDescription aria-live="polite" className="text-xs">
        {preview
          ? t("people.panel.timeOff.startingBalance.preview", {
              before: formatDays(preview.remainingBefore),
              after: formatDays(preview.remainingAfter),
            })
          : previewFailed
            ? t("people.panel.timeOff.startingBalance.previewFailed")
            : change || draft.days.trim() === ""
              ? t(
                  draft.kind === "EXTRA_DAYS"
                    ? "people.panel.timeOff.startingBalance.extraDaysHint"
                    : "people.panel.timeOff.startingBalance.daysLeftHint",
                )
              : t(
                  draft.kind === "EXTRA_DAYS"
                    ? "people.panel.timeOff.startingBalance.extraDaysInvalid"
                    : "people.panel.timeOff.startingBalance.daysLeftInvalid",
                )}
      </DialogDescription>
    </BalanceDialog>
  );
}
