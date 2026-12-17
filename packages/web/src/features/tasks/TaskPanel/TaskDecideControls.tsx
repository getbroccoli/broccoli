import { Link } from "@tanstack/react-router";
import { TaskResultButtons } from "@getbroccoli/web-sdk/tasks";
import { buttonVariants } from "@getbroccoli/web-sdk/ui";

import { t } from "@/i18n";

import type { TaskRow } from "../taskText";
import { useTaskActions } from "../useTaskActions";
import { TaskFinishControl } from "./TaskFinishControl";

type Props = {
  task: TaskRow;
  chosenCode: string | null;
  setChosenCode: (code: string) => void;
  actions: ReturnType<typeof useTaskActions>;
};

/** How the holder finishes a task: its form's buttons, Mark done, or its page. */
export function TaskDecideControls({ task, chosenCode, setChosenCode, actions }: Props) {
  const form = task.resultForm;
  if (!form) {
    // A page task is done only by giving its page a result.
    return task.type === "PROCESS_PAGE_TO_DO" ? (
      <Link
        to="/tasks/$taskId/page"
        params={{ taskId: task.id }}
        className={buttonVariants({ size: "sm" })}
      >
        {t("tasks.openPage")}
      </Link>
    ) : (
      <TaskFinishControl
        pending={actions.isPending}
        onMarkDone={() => void actions.markDone(task.id)}
      />
    );
  }
  if (form.kind !== "CHOICE" || form.display !== "BUTTONS") return null;
  return (
    <TaskResultButtons
      options={form.options}
      chosenCode={chosenCode}
      isPending={actions.isPending}
      onChoose={(option) =>
        option.commentRequired
          ? setChosenCode(option.code)
          : void actions.markDone(task.id, { code: option.code, comment: null })
      }
    />
  );
}
