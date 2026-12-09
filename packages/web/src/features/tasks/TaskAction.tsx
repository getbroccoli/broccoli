import { Link } from "@tanstack/react-router";
import { Button, buttonVariants } from "@getbroccoli/web-sdk/ui";

import { t } from "@/i18n";

import type { TaskRow } from "./taskText";
import { useTaskActions } from "./useTaskActions";

type Props = {
  task: TaskRow;
  /** Runs once the task is marked done, as it may then leave the list holding focus. */
  onDone?: () => void;
};

/**
 * The next step on a task the viewer holds: its page when a process gives one, the Sandboxes page
 * for a sandbox review, Answer in its panel when it asks for a result, else Mark done.
 */
export function TaskAction({ task, onDone }: Props) {
  const actions = useTaskActions();
  // A page task is done only by giving its page a result.
  if (task.type === "PROCESS_PAGE_TO_DO") {
    return (
      <Link
        to="/tasks/$taskId/page"
        params={{ taskId: task.id }}
        className={buttonVariants({ size: "xs", variant: "outline" })}
      >
        {t("tasks.openPage")}
      </Link>
    );
  }
  // A sandbox review has no page of its own: the build it asks about is on the Sandboxes page.
  if (task.type === "SANDBOX_REVIEW_TO_DO") {
    return (
      <Link to="/settings/sandboxes" className={buttonVariants({ size: "xs", variant: "outline" })}>
        {t("tasks.review")}
      </Link>
    );
  }
  // A task that asks for a result is answered in its panel, not with one click.
  return task.resultForm ? (
    <Link
      to="/tasks/$taskId"
      params={{ taskId: task.id }}
      className={buttonVariants({ size: "xs", variant: "outline" })}
    >
      {t("tasks.answer")}
    </Link>
  ) : (
    <Button
      size="xs"
      variant="outline"
      disabled={actions.isPending}
      onClick={() =>
        void actions.markDone(task.id).then((outcome) => outcome === "DONE" && onDone?.())
      }
    >
      {t("tasks.markDone")}
    </Button>
  );
}
