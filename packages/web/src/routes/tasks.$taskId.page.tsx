import { createFileRoute } from "@tanstack/react-router";

import { readTaskPage, TaskPageView } from "@/features/processes";
import { requireFinishedSetup } from "@/features/setup";
import { FullScreenShell } from "@/shell";

/**
 * The page a process's task gives the viewer, beside the app's routes as a manual process is: its
 * process's layout picks its frame, full screen here or the app shell the root route draws.
 */
export const Route = createFileRoute("/tasks/$taskId/page")({
  beforeLoad: (gate) => ({ me: requireFinishedSetup(gate) }),
  loader: ({ context, params }) => readTaskPage(context.apolloClient, params.taskId),
  component: function TaskPageRoute() {
    const taskPage = Route.useLoaderData();
    // A new key per visit, so each page starts from its own state.
    const page = (
      <TaskPageView key={`${taskPage.task.id}/${taskPage.page.visit}`} taskPage={taskPage} />
    );
    return taskPage.process.layout === "FULL_SCREEN" ? (
      <FullScreenShell>{page}</FullScreenShell>
    ) : (
      page
    );
  },
});
