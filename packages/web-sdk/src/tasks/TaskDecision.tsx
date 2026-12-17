import { useState } from "react";

import { t } from "../copy";
import type { RefetchQuery } from "../data";
import type { TaskResultInput } from "../graphql";
import { useAppTaskActions, type TaskDecisionForm, type MarkDoneOutcome } from "./taskActions";
import {
  clearTaskDecisionDraft,
  readTaskDecisionDraft,
  saveTaskDecisionDraft,
} from "./taskDecisionDrafts";
import { TaskItemDecision } from "./TaskItemDecision";
import { TaskItemTitle } from "./TaskItemDecisionRow";
import { TaskResultButtons } from "./TaskResultButtons";
import { TaskResultForm } from "./TaskResultForm";

type Props = {
  task: { id: string; resultForm: TaskDecisionForm };
  /** Active queries a decision changes, refetched once it is made, before `onSettled`. */
  refetch: RefetchQuery[];
  /**
   * Runs once the decision is made, or refused because the task changed meanwhile; after a failure
   * that may not have reached the API, the form stays, with its comment, to try again.
   */
  onSettled: (outcome: Exclude<MarkDoneOutcome, "FAILED">) => void;
  /** The requester's first name, for the comment placeholder. */
  commentForName?: string | null;
  /**
   * The draft of a partial item decision: choices stay in local storage, reasons and comments in
   * this page only. A decision made or cancelled clears it; a refused one keeps it. None keeps no
   * draft.
   */
  draftKey?: string | null;
  /** Current assignee's display name for the choices. Enables delegation and requires a comment. */
  forAssignee?: string | null;
  /** The Tasks panel uses the page decision path. */
  inTaskPanel?: boolean;
  /** Runs when the person cancels an item decision, after its draft is cleared. */
  onCancel?: () => void;
};

/**
 * A task's result form outside its panel, such as its decision in Tasks or on a record's dialog:
 * choice buttons or choices, or one decision per item, with comments when they are needed.
 */
export function TaskDecision({
  task,
  refetch,
  onSettled,
  commentForName = null,
  draftKey = null,
  forAssignee = null,
  inTaskPanel = false,
  onCancel,
}: Props) {
  const actions = useAppTaskActions({ refetch });
  const form = task.resultForm;
  const items = form.items ?? [];
  const singleItem = form.kind === "ITEMS" && items.length === 1 ? items[0] : null;
  const singleDraftKey = singleItem ? draftKey : null;
  const [singleDraft] = useState(() => readTaskDecisionDraft(singleDraftKey));
  const [chosenCode, setChosenCode] = useState<string | null>(
    singleItem ? (singleDraft?.choices[singleItem.position] ?? null) : null,
  );
  // A single item's choice and reason form its draft, as a list of items does.
  const keepSingle = (code: string | null, comment: string) => {
    if (!singleItem || !singleDraftKey) return;
    const { position } = singleItem;
    saveTaskDecisionDraft(singleDraftKey, {
      choices: code === "approved" || code === "rejected" ? { [position]: code } : {},
      reasons: comment ? { [position]: comment } : {},
      comment: "",
    });
  };
  const [singleComment, setSingleComment] = useState(
    singleItem ? (singleDraft?.reasons[singleItem.position] ?? "") : "",
  );
  const choice = choiceFormOf(form, forAssignee, singleItem ?? null);
  const finish = async (result: TaskResultInput) => {
    const outcome = await actions.markDone(task.id, result, {
      forAssignee: Boolean(forAssignee),
      fromDialog: !inTaskPanel,
    });
    if (outcome === "DONE" && draftKey) clearTaskDecisionDraft(draftKey);
    if (outcome !== "FAILED") onSettled(outcome);
    return outcome;
  };
  const finishChoice = (result: TaskResultInput) => {
    if (!singleItem) return finish({ code: result.code, comment: result.comment ?? null });
    const code = result.code ?? "approved";
    const comment = result.comment?.trim() || null;
    return finish({
      items: [
        {
          position: singleItem.position,
          code,
          ...(code === "rejected" && comment ? { comment } : {}),
        },
      ],
      comment: forAssignee ? comment : null,
    });
  };
  if (form.kind === "ITEMS" && items.length > 1) {
    return (
      <TaskItemDecision
        key={JSON.stringify([task.id, draftKey])}
        items={items}
        requireRejectReason={Boolean(form.requireRejectReason)}
        commentForName={commentForName}
        forAssignee={forAssignee}
        draftKey={draftKey}
        isPending={actions.isPending}
        onSubmit={finish}
        onCancel={() => {
          if (draftKey) clearTaskDecisionDraft(draftKey);
          onCancel?.();
        }}
      />
    );
  }
  if (singleItem?.readable === false) {
    return (
      <p className="text-sm text-muted-foreground" role="status">
        {t("tasks.decision.itemsUnreadable")}
      </p>
    );
  }
  return (
    <div className="flex flex-col gap-3">
      {singleItem && <TaskItemTitle item={singleItem} />}
      {choice.display === "BUTTONS" && (
        <TaskResultButtons
          options={choice.options}
          chosenCode={chosenCode}
          isPending={actions.isPending}
          onChoose={(option) =>
            option.commentRequired
              ? (setChosenCode(option.code), keepSingle(option.code, singleComment))
              : void finishChoice({ code: option.code, comment: null })
          }
        />
      )}
      <TaskResultForm
        form={{ kind: "CHOICE", display: choice.display, options: choice.options }}
        chosenCode={chosenCode}
        onChoose={(code) => {
          setChosenCode(code);
          keepSingle(code, singleComment);
        }}
        initialComment={singleComment}
        onCommentChange={(comment) => {
          setSingleComment(comment);
          keepSingle(chosenCode, comment);
        }}
        isPending={actions.isPending}
        onSend={(result) => void finishChoice(result)}
      />
    </div>
  );
}

function choiceFormOf(
  form: TaskDecisionForm,
  forAssignee: string | null,
  singleItem: { position: number } | null,
) {
  if (singleItem) {
    return {
      display: "BUTTONS" as const,
      options: [
        {
          code: "approved",
          label: forAssignee
            ? t("tasks.decision.approveFor", { name: forAssignee })
            : t("tasks.decision.approve"),
          commentRequired: Boolean(forAssignee),
        },
        {
          code: "rejected",
          label: forAssignee
            ? t("tasks.decision.rejectFor", { name: forAssignee })
            : t("tasks.decision.reject"),
          commentRequired: Boolean(forAssignee) || Boolean(form.requireRejectReason),
        },
      ],
    };
  }
  return {
    display: form.display ?? "BUTTONS",
    options: (form.options ?? []).map((option) => ({
      ...option,
      label: forAssignee ? labelFor(option.code, option.label, forAssignee) : option.label,
      commentRequired: forAssignee ? true : option.commentRequired,
    })),
  };
}

function labelFor(code: string, fallback: string, name: string): string {
  if (code === "approved") return t("tasks.decision.approveFor", { name });
  if (code === "rejected") return t("tasks.decision.rejectFor", { name });
  return fallback;
}
