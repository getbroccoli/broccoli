import { createFileRoute, Outlet, redirect, stripSearchParams } from "@tanstack/react-router";

import {
  DEFAULT_TEST_PERMISSIONS_SEARCH,
  PermissionSettings,
  testPermissionsSearch,
} from "@/features/settings";

export const Route = createFileRoute("/_authenticated/settings/permissions")({
  validateSearch: testPermissionsSearch,
  search: { middlewares: [stripSearchParams(DEFAULT_TEST_PERMISSIONS_SEARCH)] },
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
