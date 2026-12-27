import { createFileRoute, useNavigate } from "@tanstack/react-router";

import { ProcessBuilder } from "@/features/settings";

export const Route = createFileRoute("/_authenticated/settings/processes/$processKey")({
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
