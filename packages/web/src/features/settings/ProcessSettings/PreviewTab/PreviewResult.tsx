import { dayMonthYear } from "@getbroccoli/web-sdk/format";
import { Notice } from "@getbroccoli/web-sdk/ui";

import { t } from "@/i18n";

import { stepTitle } from "../definition";
import { ApprovalResult } from "./ApprovalResult";
import {
  personWords,
  type Preview,
  type PreviewContext,
  type PreviewTask,
  stepWords,
} from "./previewWords";
import { TaskCard } from "./TaskCard";

type Props = {
  preview: Preview;
  context: PreviewContext;
  onAnswer: (task: PreviewTask, answer: string | null) => void;
};

/** What the process would do, in the order its tasks start. */
export function PreviewResult({ preview, context, onAnswer }: Props) {
  const { view } = context;
  if (!preview.isStarted) return <p className="text-sm">{t("processPreview.notStarted")}</p>;
  const withTask = new Set(preview.tasks.map(({ stepKey }) => stepKey));
  const others = preview.steps.filter(({ stepKey }) => !withTask.has(stepKey));
  const cancelled = new Set(
    preview.steps
      .filter(({ skipReason }) => skipReason === "APPROVAL_ALREADY_DECIDED")
      .map(({ stepKey }) => stepKey),
  );
  return (
    <>
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h2 className="font-semibold">{t("processPreview.result")}</h2>
        <p className="text-sm text-muted-foreground">
          {t("processPreview.starts", { day: dayMonthYear(preview.startDay) })}{" "}
          {t(preview.isFinished ? "processPreview.finished" : "processPreview.unfinished")}
        </p>
      </div>
      {preview.repeatedDeciders.map(({ personId, stepKeys }) => (
        <Notice key={personId}>
          {t("processPreview.repeated", {
            person: personWords(personId, context),
            steps: stepKeys.map((key) => `“${stepTitle(key, view)}”`).join(t("processPreview.and")),
          })}
        </Notice>
      ))}
      {preview.approval && (
        <ApprovalResult approval={preview.approval} tasks={preview.tasks} context={context} />
      )}
      {preview.tasks.length === 0 ? (
        <p className="text-sm">{t("processPreview.noTasks")}</p>
      ) : (
        <ol className="flex flex-col gap-3">
          {preview.tasks.map((task, index) => (
            <TaskCard
              key={`${task.stepKey}:${task.attempt}`}
              number={index + 1}
              task={task}
              isCancelled={cancelled.has(task.stepKey) && !task.doneOn}
              context={context}
              onAnswer={(answer) => onAnswer(task, answer)}
            />
          ))}
        </ol>
      )}
      {others.length > 0 && (
        <section className="flex flex-col gap-2 border-t border-border pt-4">
          <h3 className="text-sm font-semibold">{t("processPreview.others")}</h3>
          <ul className="flex flex-col gap-2 text-sm">
            {others.map((step) => (
              <li key={step.stepKey}>
                <span className="font-medium">{stepTitle(step.stepKey, view)}</span>
                <span className="block text-muted-foreground">{stepWords(step, view)}</span>
              </li>
            ))}
          </ul>
        </section>
      )}
    </>
  );
}
