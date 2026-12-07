import { createFileRoute, useNavigate } from "@tanstack/react-router";

import { PermissionStack } from "@/features/settings";

export const Route = createFileRoute("/_authenticated/settings/permissions/new")({
  component: function NewProfilePage() {
    const navigate = useNavigate();
    return (
      <PermissionStack
        profileKey={null}
        onClose={() => void navigate({ to: "/settings/permissions" })}
      />
    );
  },
});
