import { type ReactNode, useState } from "react";

import { t } from "../copy";
import type { TaskResultInput } from "../graphql";
import { Button, cn } from "../ui";
import {
  approveUndecided,
  canSubmitItems,
  decidedCount,
  type DecisionRules,
  type ItemChoice,
  itemResults,
  startDecision,
} from "./itemDecisions";
import type { MarkDoneOutcome, TaskDecisionItem } from "./taskActions";
import { TaskDecisionComment } from "./TaskDecisionComment";
import {
  readTaskDecisionDraft,
  saveTaskDecisionDraft,
  type TaskDecisionDraft,
} from "./taskDecisionDrafts";
import { TaskItemChoice } from "./TaskItemChoice";
import { TaskItemDetails } from "./TaskItemDetails";
import { TaskItemList } from "./TaskItemList";
import { TaskItemNotes } from "./TaskItemNotes";
import { TaskItemStep } from "./TaskItemStep";

type Props = {
  items: TaskDecisionItem[];
  requireRejectReason: boolean;
  commentForName: string | null;
  forAssignee: string | null;
  draftKey: string | null;
  isPending: boolean;
  itemPreview?: (item: TaskDecisionItem) => ReactNode;
  about?: ReactNode;
  onSubmit: (result: TaskResultInput) => Promise<MarkDoneOutcome>;
  onCancel: () => void;
};

/**
 * An approval that asks one decision per item: the items, the selected one's preview, and its
 * details with Approve and Reject. A phone shows one item at a time in place of the list.
 */
export function TaskItemDecision({
  items,
  requireRejectReason,
  commentForName,
  forAssignee,
  draftKey,
  isPending,
  itemPreview,
  about,
  onSubmit,
  onCancel,
}: Props) {
  const [draft, setDraft] = useState<TaskDecisionDraft>(() =>
    startDecision(items, readTaskDecisionDraft(draftKey)),
  );
  const [selected, setSelected] = useState(0);
  const index = Math.min(selected, items.length - 1);
  const item = items[index];
  if (!item) return null;
  const { position } = item;
  const rules: DecisionRules = { requireRejectReason, commentRequired: Boolean(forAssignee) };
  const unreadable = items.some(({ readable }) => readable === false);
  const canSubmit = !isPending && canSubmitItems(items, draft, rules);
  const update = (next: TaskDecisionDraft) => {
    setDraft(next);
    saveTaskDecisionDraft(draftKey, next);
  };
  const choose = (choice: ItemChoice) =>
    update({ ...draft, choices: { ...draft.choices, [position]: choice } });
  const cancel = () => {
    setDraft(startDecision(items, null));
    onCancel();
  };
  return (
    <div className="flex min-h-0 flex-1 flex-col">
      {items.length > 1 && <TaskItemStep index={index} total={items.length} onStep={setSelected} />}
      <div className="subtle-scrollbar flex min-h-0 flex-1 flex-col gap-5 overflow-y-auto px-4 pt-4 md:gap-8 md:px-6 md:py-6">
        <div
          className={cn(
            "flex flex-1 flex-col gap-5 md:grid md:flex-none md:items-start md:gap-7",
            itemPreview
              ? "md:grid-cols-[17rem_minmax(0,1fr)_minmax(0,1.1fr)]"
              : "md:grid-cols-[19rem_minmax(0,1fr)]",
          )}
        >
          <div className="flex flex-col gap-3 max-md:hidden">
            <div className="flex h-7 items-center justify-between gap-2">
              <h3 className="text-sm font-medium">
                {items.length === 1
                  ? t("tasks.decision.itemsOne")
                  : t("tasks.decision.items", { count: String(items.length) })}
              </h3>
              {items.length > 1 && (
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  disabled={isPending || unreadable}
                  onClick={() => update(approveUndecided(items, draft))}
                >
                  {t("tasks.decision.approveAll")}
                </Button>
              )}
            </div>
            <TaskItemList
              items={items}
              draft={draft}
              rules={rules}
              selected={position}
              onSelect={(chosen) =>
                setSelected(items.findIndex((candidate) => candidate.position === chosen))
              }
            />
          </div>
          {/* A phone lays these parts out as one column; a wide screen keeps the last two together. */}
          {itemPreview && (
            <div key={position} className="max-md:order-2">
              {itemPreview(item)}
            </div>
          )}
          <div className="contents md:flex md:flex-col md:gap-5">
            <TaskItemNotes item={item} />
            <div className="max-md:order-3">
              <TaskItemDetails item={item} />
            </div>
            <div className="max-md:sticky max-md:bottom-0 max-md:order-5 max-md:-mx-4 max-md:mt-auto max-md:bg-background max-md:px-4 max-md:py-3">
              <TaskItemChoice
                item={item}
                choice={draft.choices[position] ?? null}
                reason={draft.reasons[position] ?? ""}
                requireRejectReason={requireRejectReason}
                isPending={isPending}
                onChoose={choose}
                onReason={(reason) =>
                  update({ ...draft, reasons: { ...draft.reasons, [position]: reason } })
                }
              />
            </div>
            <div className={cn("max-md:order-4", index < items.length - 1 && "max-md:hidden")}>
              <TaskDecisionComment
                value={draft.comment}
                forName={commentForName}
                required={rules.commentRequired}
                disabled={isPending}
                onChange={(comment) => update({ ...draft, comment })}
              />
            </div>
          </div>
          {about && <div className="max-md:order-4 md:col-span-full">{about}</div>}
        </div>
      </div>
      <footer className="flex flex-wrap items-center justify-between gap-3 border-t border-border px-4 py-3 md:px-6 md:py-4">
        <span role="status" className="text-[13px] text-muted-foreground tabular-nums">
          {unreadable
            ? t("tasks.decision.itemsUnreadable")
            : t("tasks.decision.decided", {
                decided: String(decidedCount(items, draft, rules)),
                total: String(items.length),
              })}
        </span>
        <div className="flex items-center gap-2">
          <Button type="button" variant="ghost" disabled={isPending} onClick={cancel}>
            {t("tasks.decision.cancel")}
          </Button>
          <Button
            type="button"
            disabled={!canSubmit}
            onClick={() => void onSubmit(itemResults(items, draft))}
          >
            {forAssignee
              ? t("tasks.decision.submitFor", { name: forAssignee })
              : t("tasks.decision.submit")}
          </Button>
        </div>
      </footer>
    </div>
  );
}
