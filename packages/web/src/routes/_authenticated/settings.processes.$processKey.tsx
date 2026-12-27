import { createFileRoute, stripSearchParams, useNavigate } from "@tanstack/react-router";

import {
  DEFAULT_PROCESS_BUILDER_SEARCH,
  ProcessBuilder,
  processBuilderSearch,
} from "@/features/settings";

export const Route = createFileRoute("/_authenticated/settings/processes/$processKey")({
  validateSearch: processBuilderSearch,
  search: { middlewares: [stripSearchParams(DEFAULT_PROCESS_BUILDER_SEARCH)] },
  component: function ProcessBuilderPage() {
    const { processKey } = Route.useParams();
    const navigate = useNavigate();
    return (
      <ProcessBuilder
        key={processKey}
        processKey={processKey}
        onClose={() => void navigate({ to: "/settings/processes" })}
      />
    );
  },
});
