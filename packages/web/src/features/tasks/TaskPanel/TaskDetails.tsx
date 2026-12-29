import { useLazyQuery, useQuery } from "@apollo/client/react";
import { useRouteContext } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { toast } from "sonner";
import {
  clearTaskDecisionDraft,
  TaskDecision,
  taskDecisionDraftKey,
  TaskResultForm,
} from "@getbroccoli/web-sdk/tasks";

import { t } from "@/i18n";

import {
  MyTasksDocument,
  TaskDecisionResultDocument,
  type TaskPanelQuery,
} from "@/__generated__/graphql";

import { isOpen, nextApproval, type TaskRow } from "../taskText";
import { useTaskActions } from "../useTaskActions";
import { ApprovalItemPreview } from "./ApprovalItemPreview";
import { DeleteTaskDialog } from "./DeleteTaskDialog";
import { TaskBody } from "./TaskBody";
import { TaskDecided } from "./TaskDecided";
import { TaskDetailsHeader } from "./TaskDetailsHeader";
import { itemApprovalLine } from "./taskDetailsText";

type Props = {
  task: NonNullable<TaskPanelQuery["task"]>;
  /** Adds the next page of the approval's attachments to the panel. */
  onLoadMoreAttachments: () => void;
  /** Closes the panel. */
  onClose: () => void;
  /** Closes the panel once the task is decided or deleted, unless the reader already left it. */
  onFinished: () => void;
};

/** A loaded task: its header, then what is asked, or an item approval's decisions. */
export function TaskDetails({ task, onLoadMoreAttachments, onClose, onFinished }: Props) {
  const { me } = useRouteContext({ from: "/_authenticated" });
  const viewerId = me.employee?.id ?? null;
  const actions = useTaskActions();
  const [readDecisionResult] = useLazyQuery(TaskDecisionResultDocument, {
    // The answers are new on the server; no nudge reaches the person who just gave them.
    fetchPolicy: "network-only",
  });
  const [deleting, setDeleting] = useState(false);
  const [chosenCode, setChosenCode] = useState<string | null>(null);
  const asked = task.askedBy?.id === viewerId;
  const canDelete = asked && isOpen(task) && task.type === "MANUAL_TO_DO";
  const canFinish = task.assignee.id === viewerId && task.status === "TO_DO";
  const form = task.resultForm;
  const decidesItems = canFinish && form?.kind === "ITEMS";
  // Read while the reader decides, so the next approval is known the moment this one is sent.
  const { data: mine } = useQuery(MyTasksDocument, { skip: !decidesItems });
  const upcoming = mine ? nextApproval(mine.myTasks.needsYou, task.id, viewerId) : null;
  const [next, setNext] = useState<TaskRow | null>(null);
  const draftKey =
    form?.kind === "ITEMS" ? taskDecisionDraftKey({ userId: me.id, taskId: task.id }) : null;
  useEffect(() => {
    if (task.status !== "TO_DO" && draftKey) clearTaskDecisionDraft(draftKey);
  }, [task.status, draftKey]);

  if (next) return <TaskDecided task={task} next={next} onClose={onClose} />;
  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <TaskDetailsHeader
        task={task}
        hasApproval={Boolean(task.approval)}
        itemLine={decidesItems ? itemApprovalLine(task, form.items?.length ?? 0) : null}
        canFinish={canFinish}
        canDelete={canDelete}
        chosenCode={chosenCode}
        setChosenCode={setChosenCode}
        actions={actions}
        onDeleteClick={() => setDeleting(true)}
      />
      {decidesItems ? (
        <TaskDecision
          task={{ id: task.id, resultForm: form }}
          refetch={[]}
          onSettled={(outcome) => {
            // The mutation returns the task; only the items' answers are read again. A refused
            // decision forgets the task, so the panel reads it whole.
            if (outcome !== "DONE") return;
            if (!upcoming) return onFinished();
            // The screen that follows says what was sent.
            toast.dismiss(task.id);
            setNext(upcoming);
            void readDecisionResult({ variables: { id: task.id } }).catch(() => undefined);
          }}
          commentForName={task.askedBy?.firstName ?? null}
          draftKey={draftKey}
          inTaskPanel
          onCancel={onClose}
          itemPreview={(item) => <ApprovalItemPreview item={item} />}
          about={
            <details>
              <summary className="cursor-pointer text-sm font-medium">
                {t("tasks.approval.about")}
              </summary>
              <div className="pt-5">
                <TaskBody
                  task={task}
                  viewerId={viewerId}
                  onLoadMoreAttachments={onLoadMoreAttachments}
                />
              </div>
            </details>
          }
        />
      ) : (
        <div className="subtle-scrollbar flex-1 overflow-y-auto px-6 py-6">
          <TaskBody task={task} viewerId={viewerId} onLoadMoreAttachments={onLoadMoreAttachments}>
            {canFinish && form?.kind === "CHOICE" && (
              <TaskResultForm
                form={form}
                chosenCode={chosenCode}
                onChoose={setChosenCode}
                isPending={actions.isPending}
                onSend={(result) => void actions.markDone(task.id, result)}
              />
            )}
          </TaskBody>
        </div>
      )}
      <DeleteTaskDialog
        open={deleting}
        onOpenChange={setDeleting}
        assigneeName={task.assignee.firstName}
        isPending={actions.isPending}
        onDelete={async () => {
          const deleted = await actions.delete(task.id);
          if (deleted) onFinished();
          return deleted;
        }}
      />
    </div>
  );
}
