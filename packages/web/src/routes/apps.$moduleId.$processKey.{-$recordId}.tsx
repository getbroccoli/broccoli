import { createFileRoute } from "@tanstack/react-router";

import { ManualProcessPage, readManualProcessLayout } from "@/features/processes";
import { requireFinishedSetup } from "@/features/setup";
import { FullScreenShell, NotFoundPage } from "@/shell";

/**
 * A manual process, beside the app's routes rather than under them: behind the same sign-in gate,
 * its layout picks its frame, full screen here or the app shell the root route draws.
 */
export const Route = createFileRoute("/apps/$moduleId/$processKey/{-$recordId}")({
  // The run to go on with, once one of its pages went to someone else.
  validateSearch: (search): { run?: string; tab?: string } => ({
    ...(typeof search.run === "string" && { run: search.run }),
    ...(typeof search.tab === "string" && { tab: search.tab }),
  }),
  beforeLoad: (gate) => ({ me: requireFinishedSetup(gate) }),
  loader: ({ context, params }) =>
    readManualProcessLayout(context.apolloClient, params.moduleId, params.processKey),
  // This match owns the not-found page, so a missing process is not a successful
  // match with no loader data. The screen reads that data.
  notFoundComponent: NotFoundPage,
  component: function ManualProcessRoute() {
    const layout = Route.useLoaderData();
    const { moduleId, processKey, recordId } = Route.useParams();
    const { run } = Route.useSearch();
    // A new key per address, so each opens its own screen run.
    const page = (
      <ManualProcessPage
        key={`${moduleId}/${processKey}/${recordId ?? ""}/${run ?? ""}`}
        moduleId={moduleId}
        processKey={processKey}
        recordId={recordId ?? null}
        runId={run ?? null}
      />
    );
    return layout === "FULL_SCREEN" ? <FullScreenShell>{page}</FullScreenShell> : page;
  },
});
