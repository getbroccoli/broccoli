import { createFileRoute, useNavigate } from "@tanstack/react-router";

import { PermissionStack } from "@/features/settings";

export const Route = createFileRoute("/_authenticated/settings/permissions/$profileKey")({
  component: function PermissionStackPage() {
    const { profileKey } = Route.useParams();
    const navigate = useNavigate();
    return (
      <PermissionStack
        profileKey={profileKey}
        onClose={() => void navigate({ to: "/settings/permissions" })}
      />
    );
  },
});
