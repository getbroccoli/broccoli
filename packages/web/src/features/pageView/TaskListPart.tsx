import { useQuery } from "@apollo/client/react";
import { Link } from "@tanstack/react-router";
import { useViewer } from "@getbroccoli/web-sdk/people";

import { MyTasksDocument } from "@/__generated__/graphql";
import { t } from "@/i18n";

/** The viewer's own tasks to do, each opening its page when a process gives one, else the task. */
export function TaskListPart() {
  const me = useViewer();
  // The server groups the tasks, and completing one in this tab regroups them without a nudge.
  const { data } = useQuery(MyTasksDocument, { fetchPolicy: "cache-and-network" });
  if (!data) return null;
  const viewerId = me.employee?.id ?? null;
  const tasks = data.myTasks.needsYou.filter(
    (task) => task.status === "TO_DO" && task.assignee.id === viewerId,
  );
  if (tasks.length === 0)
    return <p className="text-sm text-muted-foreground">{t("processes.taskList.empty")}</p>;
  return (
    <ul className="flex flex-col divide-y divide-border rounded-xl border border-border">
      {tasks.map((task) => (
        <li key={task.id}>
          <Link
            to={task.type === "PROCESS_PAGE_TO_DO" ? "/tasks/$taskId/page" : "/tasks/$taskId"}
            params={{ taskId: task.id }}
            className="block px-4 py-3 text-sm font-medium hover:bg-muted"
          >
            {task.title}
          </Link>
        </li>
      ))}
    </ul>
  );
}
