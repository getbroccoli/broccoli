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
 * The next step on a task the viewer holds: its page when a process gives one, Studio for a preview
 * review, Answer in its panel when it asks for a result, else Mark done.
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
  // A preview task has no page of its own: it opens Studio, to try the version or to see it live.
  if (task.type === "SANDBOX_REVIEW_TO_DO" || task.type === "SANDBOX_VERSION_PUBLISHED_TO_DO") {
    const published = task.type === "SANDBOX_VERSION_PUBLISHED_TO_DO";
    return (
      <Link to="/settings/studio" className={buttonVariants({ size: "xs", variant: "outline" })}>
        {t(published ? "tasks.openStudio" : "tasks.tryInStudio")}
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
