import { createFileRoute, useNavigate } from "@tanstack/react-router";

import { RequestPage } from "@/features/processes";

export const Route = createFileRoute("/_authenticated/requests/$processKey")({
  component: function Request() {
    const { processKey } = Route.useParams();
    const navigate = useNavigate();
    return (
      <RequestPage
        key={processKey}
        processKey={processKey}
        onSent={() => void navigate({ to: "/requests" })}
      />
    );
  },
});
