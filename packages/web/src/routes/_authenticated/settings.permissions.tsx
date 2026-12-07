import { createFileRoute, Outlet, redirect } from "@tanstack/react-router";

import { PermissionSettings } from "@/features/settings";

export const Route = createFileRoute("/_authenticated/settings/permissions")({
  beforeLoad: ({ context: { me } }) => {
    if (!me.operations.includes("MANAGE_PERMISSIONS") || me.actingAs) {
      throw redirect({ to: "/", replace: true });
    }
  },
  component: () => (
    <>
      <PermissionSettings />
      {/* One profile, or a new one, opens over the list. */}
      <Outlet />
    </>
  ),
});
