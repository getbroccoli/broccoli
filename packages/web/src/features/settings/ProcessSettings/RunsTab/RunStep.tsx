import { calendarDayOf, dayMonthYear } from "@getbroccoli/web-sdk/format";
import { StatusPill } from "@getbroccoli/web-sdk/ui";

import type { ProcessRunDetailsFieldsFragment } from "@/__generated__/graphql";
import { personName } from "@/features/employees";
import { t } from "@/i18n";

type Step = ProcessRunDetailsFieldsFragment["steps"][number];

type Props = {
  step: Step;
};

export function RunStep({ step }: Props) {
  const { status, result } = step;
  return (
    <li className="flex flex-wrap items-start justify-between gap-2 border-b border-border px-4 py-3 text-sm last:border-0">
      <div className="min-w-0">
        <p className="font-semibold [overflow-wrap:anywhere]">
          {step.title ?? t("processBuilder.step.action")}
        </p>
        <p className="text-muted-foreground">{factsOf(step).join(" · ")}</p>
        {result?.comment && <p className="[overflow-wrap:anywhere]">“{result.comment}”</p>}
      </div>
      {/* An answer may be a no, so it is not shown as good news. */}
      <StatusPill tone={result ? "NEUTRAL" : TONES[status]}>
        {status === "STEP_COMPLETED" && result
          ? t("processRuns.step.answer", { answer: result.label })
          : t(`processRuns.step.${status}`)}
      </StatusPill>
    </li>
  );
}

const TONES = {
  STEP_WAITING_TO_START: "NEUTRAL",
  STEP_AWAITING_TASK_COMPLETION: "PENDING",
  STEP_COMPLETED: "POSITIVE",
  STEP_SKIPPED: "NEUTRAL",
  STEP_NOT_REACHED: "NEUTRAL",
  STEP_CANCELLED: "NEUTRAL",
} as const;

/** Who has the step's task and when it was due or done, or why it was skipped. */
function factsOf({ task, finishedAt, skipReason }: Step): string[] {
  if (skipReason) return [t(`processRuns.skipped.${skipReason}`)];
  return [
    task?.assignee && personName(task.assignee),
    task?.isOpen && task.dueDate && t("processRuns.step.due", { day: dayMonthYear(task.dueDate) }),
    finishedAt &&
      t("processRuns.step.done", { day: dayMonthYear(calendarDayOf(new Date(finishedAt))) }),
  ].filter((fact) => typeof fact === "string" && fact !== "") as string[];
}
