import { createFileRoute } from "@tanstack/react-router";

import { PermissionSettings } from "@/features/settings";

export const Route = createFileRoute("/_authenticated/settings/permissions/")({
  component: PermissionSettings,
});
