import { createFileRoute } from "@tanstack/react-router";

import { ManualProcessPage } from "@/features/processes";

export const Route = createFileRoute("/_authenticated/apps/$moduleId/$processKey/{-$recordId}")({
  component: function ManualProcessRoute() {
    const { moduleId, processKey, recordId } = Route.useParams();
    // A new key per address, so each opens its own screen run.
    return (
      <ManualProcessPage
        key={`${moduleId}/${processKey}/${recordId ?? ""}`}
        moduleId={moduleId}
        processKey={processKey}
        recordId={recordId ?? null}
      />
    );
  },
});
