import { cn } from "@getbroccoli/web-sdk/ui";

import type { TaskStatus as Status } from "@/__generated__/graphql";
import { t } from "@/i18n";

import { OutcomeDot } from "./OutcomeDot";
import { outcomeTone, taskOutcome, type TaskRow } from "./taskText";

const TONE_DOT: Record<Status, string> = {
  TO_DO: "bg-amber-500",
  DONE: "bg-brand",
  CANCELLED: "bg-muted-foreground/40",
};

type Props = { task: TaskRow };

/** Where a task stands: the outcome it decided with its tone, else its status. */
export function TaskStatus({ task }: Props) {
  const outcome = taskOutcome(task);
  return (
    <span className="flex items-center gap-1.5 text-xs whitespace-nowrap">
      {outcome ? (
        <OutcomeDot tone={outcomeTone(outcome.code)} />
      ) : (
        <span aria-hidden className={cn("size-2 shrink-0 rounded-full", TONE_DOT[task.status])} />
      )}
      {outcome?.label ?? t(`tasks.status.${task.status}`)}
    </span>
  );
}
