import { t } from "../copy";
import { cn, StatusPill, type StatusTone } from "../ui";
import { type DecisionRules, type ItemState, itemStateOf } from "./itemDecisions";
import type { TaskDecisionItem } from "./taskActions";
import type { TaskDecisionDraft } from "./taskDecisionDrafts";
import { taskItemTitle } from "./taskItemTitle";

type Props = {
  items: readonly TaskDecisionItem[];
  draft: TaskDecisionDraft;
  rules: DecisionRules;
  /** The position of the item shown beside the list. */
  selected: number;
  onSelect: (position: number) => void;
};

/** An approval's items, each with where its decision stands and its notes. */
export function TaskItemList({ items, draft, rules, selected, onSelect }: Props) {
  return (
    <ul className="overflow-hidden rounded-xl border border-border">
      {items.map((item) => {
        const { tone, label } = STATE_PILL[itemStateOf(item, draft, rules)];
        return (
          <li key={item.position} className="border-b border-border last:border-b-0">
            <button
              type="button"
              aria-current={item.position === selected}
              onClick={() => onSelect(item.position)}
              className={cn(
                "flex w-full flex-col items-start gap-1.5 px-4 py-3 text-left outline-none focus-visible:ring-3 focus-visible:ring-ring/50 focus-visible:ring-inset",
                item.position === selected ? "bg-muted/60" : "hover:bg-muted/30",
              )}
            >
              <span
                className={cn(
                  "text-sm font-medium break-words",
                  item.readable === false && "text-muted-foreground",
                )}
              >
                {taskItemTitle(item)}
              </span>
              <span className="flex max-w-full flex-wrap gap-1.5">
                <StatusPill tone={tone}>{t(label)}</StatusPill>
                {(item.notes ?? []).map((note) => (
                  <StatusPill key={note} tone="PENDING" className="max-w-full whitespace-normal">
                    <span className="min-w-0">{note}</span>
                  </StatusPill>
                ))}
              </span>
            </button>
          </li>
        );
      })}
    </ul>
  );
}

const STATE_PILL = {
  TO_DECIDE: { tone: "NEUTRAL", label: "tasks.decision.toDecide" },
  APPROVED: { tone: "POSITIVE", label: "tasks.decision.approved" },
  REJECTED: { tone: "NEGATIVE", label: "tasks.decision.rejected" },
  REASON_NEEDED: { tone: "PENDING", label: "tasks.decision.reasonNeeded" },
} as const satisfies Record<ItemState, { tone: StatusTone; label: string }>;
