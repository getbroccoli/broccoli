import { createFileRoute } from "@tanstack/react-router";

import { PublicProcessPage } from "@/features/processes";
import { FullScreenFrame } from "@/shell";

/**
 * A public process's link, for anyone, signed in or not: the full-screen frame without a way into
 * the app, and the process's pages, reading no session.
 */
export const Route = createFileRoute("/f/$moduleId/$processKey")({
  component: function PublicProcessRoute() {
    const { moduleId, processKey } = Route.useParams();
    return (
      <FullScreenFrame company={undefined}>
        {/* A new key per address, so each opens its own screen run. */}
        <PublicProcessPage
          key={`${moduleId}/${processKey}`}
          moduleId={moduleId}
          processKey={processKey}
        />
      </FullScreenFrame>
    );
  },
});
