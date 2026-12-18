import { t } from "../copy";
import { cn, StatusPill } from "../ui";
import type { TaskDecisionItem } from "./taskActions";

type Props = {
  item: TaskDecisionItem;
  choice: "approved" | "rejected";
  reason: string;
  requireRejectReason: boolean;
  isPending: boolean;
  onChoose: (choice: "approved" | "rejected") => void;
  onReason: (reason: string) => void;
};

/** One item row of an approval decision: its title, Approve/Reject and its rejection reason. */
export function TaskItemDecisionRow({
  item,
  choice,
  reason,
  requireRejectReason,
  isPending,
  onChoose,
  onReason,
}: Props) {
  const position = String(item.position);
  const title = item.readable === false ? null : item.title;
  const name = title || t("tasks.decision.item", { position });
  const disabled = isPending || item.readable === false;
  return (
    <div className="border-b border-border px-3 py-3 last:border-b-0">
      <div className="flex flex-wrap items-center gap-3">
        <TaskItemTitle item={item} />
        <div
          role="radiogroup"
          aria-label={title ? t("tasks.decision.groupLabel", { name, position }) : name}
          className="inline-flex shrink-0 rounded-lg bg-muted p-0.5"
        >
          {(["approved", "rejected"] as const).map((option) => (
            <label
              key={option}
              className={cn(
                "cursor-pointer rounded-md px-3 py-1 text-[13px] font-medium transition-colors has-checked:bg-card has-checked:text-foreground has-checked:shadow-sm",
                choice === option
                  ? "bg-card text-foreground shadow-sm"
                  : "text-muted-foreground hover:text-foreground",
              )}
            >
              <input
                type="radio"
                name={`decision-${item.position}`}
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
      </div>
      {choice === "rejected" && (
        <label className="mt-2 flex flex-col gap-1">
          <span className="text-[12px] font-medium">{t("tasks.decision.reasonLabel")}</span>
          <input
            type="text"
            value={reason}
            maxLength={2000}
            required={requireRejectReason}
            disabled={disabled}
            onChange={(event) => onReason(event.target.value)}
            className="h-9 w-full rounded-lg border border-input bg-transparent px-2.5 text-sm outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50"
          />
        </label>
      )}
    </div>
  );
}

/** The record's title and link, or its position when it has no title, with its notes under it. */
export function TaskItemTitle({ item }: { item: TaskDecisionItem }) {
  const title = item.title || t("tasks.decision.item", { position: String(item.position) });
  const notes = item.readable === false ? [] : (item.notes ?? []);
  return (
    <div className="min-w-0 flex-1 text-[14px] font-medium">
      {item.readable === false ? (
        <span className="text-muted-foreground">{t("tasks.decision.unreadableItem")}</span>
      ) : item.openPage ? (
        <a href={item.openPage.path} className="hover:underline">
          {title}
        </a>
      ) : (
        <span>{title}</span>
      )}
      {notes.length > 0 && (
        <ul className="mt-1 flex w-full min-w-0 max-w-full flex-wrap gap-1">
          {notes.map((note) => (
            <li key={note} className="max-w-full min-w-0">
              <StatusPill tone="PENDING" className="max-w-full whitespace-normal text-left">
                <span className="min-w-0">{note}</span>
              </StatusPill>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
