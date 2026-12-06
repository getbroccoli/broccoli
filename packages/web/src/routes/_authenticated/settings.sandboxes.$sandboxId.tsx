import { createFileRoute, useNavigate } from "@tanstack/react-router";

import { SandboxPanel } from "@/features/settings";

export const Route = createFileRoute("/_authenticated/settings/sandboxes/$sandboxId")({
  component: function SandboxPanelPage() {
    const { sandboxId } = Route.useParams();
    const navigate = useNavigate();
    return (
      <SandboxPanel
        sandboxId={sandboxId}
        onClose={() => void navigate({ to: "/settings/sandboxes" })}
      />
    );
  },
});
