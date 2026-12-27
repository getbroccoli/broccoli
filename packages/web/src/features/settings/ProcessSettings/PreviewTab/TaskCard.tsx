import { dayMonthYear } from "@getbroccoli/web-sdk/format";

import { t } from "@/i18n";

import { SelectField } from "../fields";
import { DONE } from "../sampleCase";
import {
  type PreviewContext,
  type PreviewTask,
  whenWords,
  whoWords,
  whyLines,
} from "./previewWords";

type Props = {
  number: number;
  task: PreviewTask;
  /** Whether the approval was decided without it, which takes the task away again. */
  isCancelled: boolean;
  context: PreviewContext;
  /** Null leaves the task open. */
  onAnswer: (answer: string | null) => void;
};

/** One task of the preview: who, when and why, and the answer to play on with. */
export function TaskCard({ number, task, isCancelled, context, onAnswer }: Props) {
  const { attempt, title, description, doneOn, remindedOn } = task;
  const step = context.view.definition.steps.find(({ key }) => key === task.stepKey);
  const options = step?.kind === "task" ? step.task.resultForm?.options : undefined;
  const answers = options?.map(({ code, label }) => ({ value: code, label })) ?? [
    { value: DONE, label: t("processPreview.task.done") },
  ];
  return (
    <li className="flex gap-3 rounded-xl border border-border p-4">
      <span className="flex size-[22px] shrink-0 items-center justify-center rounded-full bg-muted text-[12px] font-semibold">
        {number}
      </span>
      <div className="flex min-w-0 flex-1 flex-col gap-3 text-sm">
        <div>
          <p className="font-semibold [overflow-wrap:anywhere]">
            {title}
            {attempt > 1 && (
              <span className="ml-2 font-normal text-muted-foreground">
                {t("processPreview.task.again", { attempt: String(attempt) })}
              </span>
            )}
          </p>
          {description && (
            <p className="[overflow-wrap:anywhere] whitespace-pre-line text-muted-foreground">
              {description}
            </p>
          )}
        </div>
        <dl className="grid grid-cols-[3.5rem_1fr] gap-x-3 gap-y-1">
          <dt className="text-muted-foreground">{t("processPreview.task.who")}</dt>
          <dd>{whoWords(task, context)}</dd>
          <dt className="text-muted-foreground">{t("processPreview.task.when")}</dt>
          <dd>
            {whenWords(task, context)}
            {isCancelled && <span className="block">{t("processPreview.task.cancelled")}</span>}
            {remindedOn && (
              <span className="block">
                {t("processPreview.task.reminded", { day: dayMonthYear(remindedOn) })}
              </span>
            )}
          </dd>
          <dt className="text-muted-foreground">{t("processPreview.task.why")}</dt>
          <dd>
            {whyLines(task, context).map((line) => (
              <span key={line} className="block">
                {line}
              </span>
            ))}
          </dd>
        </dl>
        <div className="max-w-60">
          <SelectField
            label={t("processPreview.task.answerOf", { step: title })}
            labelHidden
            value={options ? (task.answer ?? OPEN) : doneOn ? DONE : OPEN}
            choices={[...answers, { value: OPEN, label: t("processPreview.task.open") }]}
            onChange={(answer) => onAnswer(answer === OPEN ? null : answer)}
          />
        </div>
      </div>
    </li>
  );
}

const OPEN = "";
