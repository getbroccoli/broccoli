import { SECTION_LABEL } from "@getbroccoli/web-sdk/tasks";
import type { ReactNode } from "react";

import type { TaskPanelQuery } from "@/__generated__/graphql";
import { RecordHistory } from "@/features/records";
import { t } from "@/i18n";

import { taskDescriptionWith } from "../taskDescription";
import { formatTaskDay, isOpen, personName } from "../taskText";
import { TaskApprovalDetails } from "./TaskApprovalDetails";
import { TaskCustomFields } from "./TaskCustomFields";
import { TaskProcessRun } from "./TaskProcessRun";
import { hasOrigin, ifDoneText, originLine } from "./taskDetailsText";

type Props = {
  task: NonNullable<TaskPanelQuery["task"]>;
  viewerId: string | null;
  /** Adds the next page of the approval's attachments to the panel. */
  onLoadMoreAttachments: () => void;
  /** The form that finishes the task, under what is asked. */
  children?: ReactNode;
};

/** What is asked and by whom on the left, what acting does and where the task came from on the right. */
export function TaskBody({ task, viewerId, onLoadMoreAttachments, children }: Props) {
  const holds = task.assignee.id === viewerId;
  const asked = task.askedBy?.id === viewerId;
  const decides = task.processRun?.decidesOutcome ?? false;
  return (
    <div className="grid content-start gap-8 md:grid-cols-[minmax(0,1fr)_16rem]">
      <div className="flex flex-col gap-8">
        {task.approval ? (
          <TaskApprovalDetails task={task} onLoadMoreAttachments={onLoadMoreAttachments} />
        ) : (
          <section className="flex flex-col gap-3">
            <h3 className={SECTION_LABEL}>
              {asked
                ? t("tasks.panel.youAsk")
                : task.askedBy
                  ? t("tasks.panel.asks", { name: task.askedBy.firstName })
                  : t("tasks.panel.asksProcess")}
            </h3>
            <p className="text-[15px] leading-relaxed whitespace-pre-line">
              {task.description ?? t("tasks.panel.noDescription")}
            </p>
            {task.dueDate && (
              <p className="text-sm text-muted-foreground">
                {t("tasks.panel.due", { date: formatTaskDay(task.dueDate) })}
              </p>
            )}
          </section>
        )}
        {children}
        <TaskCustomFields task={task} />
        <RecordHistory
          recordType="TASK"
          recordId={task.id}
          description={taskDescriptionWith(
            decides,
            task.fields.map(({ field }) => field),
          )}
        />
      </div>
      <aside className="flex flex-col gap-6 self-start rounded-xl bg-muted/50 p-4 text-sm">
        {holds && isOpen(task) && (
          <section className="flex flex-col gap-1.5">
            <h3 className={SECTION_LABEL}>
              {t(decides ? "tasks.panel.ifDecide" : "tasks.panel.ifDone")}
            </h3>
            <p>{ifDoneText(task, asked, decides)}</p>
          </section>
        )}
        {hasOrigin(task) && (
          <section className="flex flex-col gap-1.5 text-muted-foreground">
            <h3 className={SECTION_LABEL}>{t("tasks.panel.from")}</h3>
            {task.askedBy && <p>{originLine(task, asked)}</p>}
            {task.status === "DONE" && (
              <p>
                {task.doneBy?.id === viewerId
                  ? t("tasks.panel.doneByYou", { date: formatTaskDay(task.doneAt!) })
                  : t("tasks.panel.doneBy", {
                      name: personName(task.doneBy),
                      date: formatTaskDay(task.doneAt!),
                    })}
              </p>
            )}
            {task.status === "CANCELLED" && (
              <p>
                {t("tasks.panel.cancelledBy", {
                  date: formatTaskDay(task.cancelledAt!),
                  reason: task.cancelReason!,
                })}
              </p>
            )}
          </section>
        )}
        {task.processRun && <TaskProcessRun task={task} viewerId={viewerId} />}
      </aside>
    </div>
  );
}
