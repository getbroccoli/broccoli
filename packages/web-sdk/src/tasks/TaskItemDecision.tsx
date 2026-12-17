import { useState } from "react";

import { t } from "../copy";
import type { TaskResultInput } from "../graphql";
import { Button } from "../ui";
import type { MarkDoneOutcome, TaskDecisionItem } from "./taskActions";
import { TaskItemDecisionRow } from "./TaskItemDecisionRow";
import {
  readTaskDecisionDraft,
  saveTaskDecisionDraft,
  type TaskDecisionDraft,
} from "./taskDecisionDrafts";

type Props = {
  items: TaskDecisionItem[];
  requireRejectReason: boolean;
  commentForName: string | null;
  forAssignee: string | null;
  draftKey: string | null;
  isPending: boolean;
  onSubmit: (result: TaskResultInput) => Promise<MarkDoneOutcome>;
  onCancel: () => void;
};

/** The item list and footer of an approval that asks one decision per item. */
export function TaskItemDecision({
  items,
  requireRejectReason,
  commentForName,
  forAssignee,
  draftKey,
  isPending,
  onSubmit,
  onCancel,
}: Props) {
  const [draft, setDraft] = useState<TaskDecisionDraft>(() =>
    normalizeDraft(items, readTaskDecisionDraft(draftKey)),
  );
  const update = (next: TaskDecisionDraft) => {
    setDraft(next);
    saveTaskDecisionDraft(draftKey, next);
  };
  const choose = (position: number, choice: "approved" | "rejected") =>
    update({ ...draft, choices: { ...draft.choices, [position]: choice } });
  const reason = (position: number, value: string) =>
    update({ ...draft, reasons: { ...draft.reasons, [position]: value } });
  const approveAll = () =>
    update({
      ...draft,
      choices: Object.fromEntries(items.map(({ position }) => [position, "approved" as const])),
    });
  const approved = items.filter(({ position }) => draft.choices[position] !== "rejected").length;
  const rejected = items.length - approved;
  const unreadable = items.some(({ readable }) => readable === false);
  const canSubmit =
    !isPending &&
    !unreadable &&
    (!forAssignee || draft.comment.trim() !== "") &&
    items.every(
      ({ position }) =>
        draft.choices[position] !== "rejected" ||
        !requireRejectReason ||
        (draft.reasons[position]?.trim() ?? "") !== "",
    );
  const submit = () => {
    if (!canSubmit) return;
    void onSubmit({
      items: items.map(({ position }) => {
        const code = draft.choices[position] ?? "approved";
        const comment = code === "rejected" ? draft.reasons[position]?.trim() || null : null;
        return { position, code, ...(comment ? { comment } : {}) };
      }),
      comment: draft.comment.trim() || null,
    });
  };
  const cancel = () => {
    update(normalizeDraft(items, null));
    onCancel();
  };
  return (
    <div className="flex flex-col gap-4">
      <div className="overflow-hidden rounded-xl border border-border">
        <div className="flex items-center justify-end border-b border-border px-3 py-2">
          <Button
            type="button"
            variant="ghost"
            size="sm"
            disabled={isPending || unreadable}
            onClick={approveAll}
          >
            {t("tasks.decision.approveAll")}
          </Button>
        </div>
        {items.map((item) => (
          <TaskItemDecisionRow
            key={item.position}
            item={item}
            choice={draft.choices[item.position] ?? "approved"}
            reason={draft.reasons[item.position] ?? ""}
            requireRejectReason={requireRejectReason}
            isPending={isPending}
            onChoose={(choice) => choose(item.position, choice)}
            onReason={(value) => reason(item.position, value)}
          />
        ))}
      </div>
      <label className="flex flex-col gap-1.5">
        <span className="text-[13px] font-medium">{t("tasks.decision.comment")}</span>
        <textarea
          value={draft.comment}
          maxLength={MAX_COMMENT_LENGTH}
          required={Boolean(forAssignee)}
          disabled={isPending}
          onChange={(event) => update({ ...draft, comment: event.target.value })}
          placeholder={
            forAssignee
              ? t("tasks.decision.commentRequired")
              : commentForName
                ? t("tasks.decision.commentPlaceholder", { name: commentForName })
                : t("tasks.decision.commentOptional")
          }
          rows={3}
          className="min-h-20 resize-none rounded-lg border border-input bg-transparent px-3 py-2 text-sm outline-none placeholder:text-muted-foreground focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50"
        />
      </label>
      {unreadable && (
        <p className="text-sm text-muted-foreground" role="status">
          {t("tasks.decision.itemsUnreadable")}
        </p>
      )}
      <div className="flex flex-wrap items-center justify-between gap-3 border-t border-border pt-3">
        <span className="text-[13px] text-muted-foreground tabular-nums">
          {t("tasks.decision.counts", {
            approved: String(approved),
            rejected: String(rejected),
          })}
        </span>
        <div className="flex items-center gap-2">
          <Button type="button" variant="ghost" size="sm" disabled={isPending} onClick={cancel}>
            {t("tasks.decision.cancel")}
          </Button>
          <Button type="button" size="sm" disabled={!canSubmit} onClick={submit}>
            {forAssignee
              ? t("tasks.decision.submitFor", { name: forAssignee })
              : t("tasks.decision.submit")}
          </Button>
        </div>
      </div>
    </div>
  );
}

function normalizeDraft(
  items: TaskDecisionItem[],
  saved: TaskDecisionDraft | null,
): TaskDecisionDraft {
  const choices: Record<number, "approved" | "rejected"> = {};
  const reasons: Record<number, string> = {};
  for (const { position } of items) {
    choices[position] = saved?.choices[position] === "rejected" ? "rejected" : "approved";
    reasons[position] = saved?.reasons[position] ?? "";
  }
  return { choices, reasons, comment: saved?.comment ?? "" };
}

/** The API's limit on a result's comment or an item's reason. */
const MAX_COMMENT_LENGTH = 2000;
