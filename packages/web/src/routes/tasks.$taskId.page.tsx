import { createFileRoute } from "@tanstack/react-router";

import { readTaskPage, TaskPageView } from "@/features/processes";
import { requireFinishedSetup } from "@/features/setup";
import { FullScreenShell, NotFoundPage } from "@/shell";

/**
 * The page a process's task gives the viewer, beside the app's routes as a manual process is: its
 * process's layout picks its frame, full screen here or the app shell the root route draws.
 */
export const Route = createFileRoute("/tasks/$taskId/page")({
  beforeLoad: (gate) => ({ me: requireFinishedSetup(gate) }),
  loader: ({ context, params }) => readTaskPage(context.apolloClient, params.taskId),
  // This match owns the not-found page, so a missing task page is not a successful
  // match with no loader data. The screen reads that data's id.
  notFoundComponent: NotFoundPage,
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
