import { dateTimeText } from "@getbroccoli/web-sdk/format";

import { t } from "@/i18n";

import { personName, type Outcome } from "../taskText";

type Props = { outcome: Outcome };

/** How the run decided, when and in whose words: "Rejected by Rachel Fox on 10 Dec 2026, 14:05". */
export function TaskApprovalDecision({ outcome }: Props) {
  const date = dateTimeText(outcome.decidedAt);
  const { label, decidedBy, comment } = outcome;
  return (
    <div className="flex flex-col gap-1">
      <p className="text-muted-foreground">
        {decidedBy
          ? t("tasks.approval.decidedBy", { outcome: label, name: personName(decidedBy), date })
          : t("tasks.approval.decidedOn", { outcome: label, date })}
      </p>
      {comment && <p className="whitespace-pre-line break-words">{comment}</p>}
    </div>
  );
}
