import { createFileRoute, notFound } from "@tanstack/react-router";

import { PublicProcessPage, startPublicScreenRun } from "@/features/processes";
import { FullScreenFrame, NotFoundPage } from "@/shell";

/**
 * A public process's link, for anyone, signed in or not: the company's full-screen frame without a
 * way into the app, and the process's pages, reading no session. Its load opens the screen run,
 * once per open, outside React, which may mount a page twice.
 */
export const Route = createFileRoute("/f/$moduleId/$processKey")({
  loader: async ({ params }) => {
    // A start that never reached Broccoli fails the load: the app's unreachable page offers Retry.
    const start = await startPublicScreenRun(params.moduleId, params.processKey);
    // eslint-disable-next-line @typescript-eslint/only-throw-error -- TanStack Router's not-found signal is a plain object.
    if (start.outcome === "refused" && start.status === 404) throw notFound();
    return start;
  },
  // This match owns the not-found page, so a missing process is not a successful
  // match with no loader data. The screen reads that data's id.
  notFoundComponent: NotFoundPage,
  component: function PublicProcessRoute() {
    const start = Route.useLoaderData();
    const { moduleId, processKey } = Route.useParams();
    return (
      // A refused start names no company: the frame shows Broccoli's own name for its page.
      <FullScreenFrame
        company={start.outcome === "opened" ? start.company : { name: null, logoUrl: null }}
      >
        {/* A new key per opened run, so each starts on its own first page. */}
        <PublicProcessPage
          key={start.outcome === "opened" ? start.screenRun.id : "refused"}
          moduleId={moduleId}
          processKey={processKey}
          start={start}
        />
      </FullScreenFrame>
    );
  },
});
