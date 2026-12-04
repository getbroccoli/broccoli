import { createFileRoute } from "@tanstack/react-router";

import { ManualProcessPage, readManualProcessLayout } from "@/features/processes";
import { requireFinishedSetup } from "@/features/setup";
import { FullScreenShell } from "@/shell";

/**
 * A manual process, beside the app's routes rather than under them: behind the same sign-in gate,
 * its layout picks its frame, full screen here or the app shell the root route draws.
 */
export const Route = createFileRoute("/apps/$moduleId/$processKey/{-$recordId}")({
  beforeLoad: (gate) => ({ me: requireFinishedSetup(gate) }),
  loader: ({ context, params }) =>
    readManualProcessLayout(context.apolloClient, params.moduleId, params.processKey),
  component: function ManualProcessRoute() {
    const layout = Route.useLoaderData();
    const { moduleId, processKey, recordId } = Route.useParams();
    // A new key per address, so each opens its own screen run.
    const page = (
      <ManualProcessPage
        key={`${moduleId}/${processKey}/${recordId ?? ""}`}
        moduleId={moduleId}
        processKey={processKey}
        recordId={recordId ?? null}
      />
    );
    return layout === "FULL_SCREEN" ? <FullScreenShell>{page}</FullScreenShell> : page;
  },
});
