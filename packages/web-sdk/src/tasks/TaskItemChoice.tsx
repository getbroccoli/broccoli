import { t } from "../copy";
import { cn } from "../ui";
import type { ItemChoice } from "./itemDecisions";
import { MAX_COMMENT_LENGTH } from "./maxCommentLength";
import type { TaskDecisionItem } from "./taskActions";
import { taskItemTitle } from "./taskItemTitle";

type Props = {
  item: TaskDecisionItem;
  choice: ItemChoice | null;
  reason: string;
  requireRejectReason: boolean;
  isPending: boolean;
  onChoose: (choice: ItemChoice) => void;
  onReason: (reason: string) => void;
};

/** Approve or Reject for one item of an approval, with the reason for rejecting it. */
export function TaskItemChoice({
  item,
  choice,
  reason,
  requireRejectReason,
  isPending,
  onChoose,
  onReason,
}: Props) {
  const position = String(item.position);
  const disabled = isPending || item.readable === false;
  return (
    <div className="flex flex-col gap-2">
      <h3 aria-hidden className="text-sm font-medium max-md:hidden">
        {t("tasks.decision.yours")}
      </h3>
      <div
        role="radiogroup"
        aria-label={t("tasks.decision.groupLabel", { name: taskItemTitle(item), position })}
        className="flex rounded-lg bg-muted p-0.5 md:self-start"
      >
        {(["approved", "rejected"] as const).map((option) => (
          <label
            key={option}
            className={cn(
              "cursor-pointer rounded-md px-4 py-1.5 text-center text-sm font-medium transition-colors has-disabled:cursor-default has-disabled:opacity-50 has-focus-visible:ring-3 has-focus-visible:ring-ring/50 max-md:flex-1 max-md:py-2.5",
              choice === option
                ? "bg-card text-foreground shadow-sm"
                : "text-muted-foreground hover:text-foreground",
            )}
          >
            <input
              type="radio"
              name={`decision-${position}`}
              value={option}
              checked={choice === option}
              disabled={disabled}
              onChange={() => onChoose(option)}
              className="sr-only"
            />
            {t(option === "approved" ? "tasks.decision.approve" : "tasks.decision.reject")}
          </label>
        ))}
      </div>
      {choice === "rejected" && (
        <label className="flex flex-col gap-1">
          <span className="flex justify-between gap-2 text-[13px] font-medium">
            {t("tasks.decision.reasonLabel")}
            {requireRejectReason && !reason.trim() && (
              // A wide screen says this in the item list.
              <span className="text-amber-950 md:hidden">{t("tasks.decision.reasonNeeded")}</span>
            )}
          </span>
          <textarea
            rows={3}
            value={reason}
            maxLength={MAX_COMMENT_LENGTH}
            required={requireRejectReason}
            disabled={disabled}
            onChange={(event) => onReason(event.target.value)}
            className="min-h-20 w-full resize-none rounded-lg border border-input bg-transparent px-3 py-2 text-sm outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50"
          />
        </label>
      )}
    </div>
  );
}
