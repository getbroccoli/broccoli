import { createFileRoute, Outlet, redirect } from "@tanstack/react-router";

import { SandboxSettings } from "@/features/settings";

/** Live's sandboxes, for the owner; a sandbox has none of its own. */
export const Route = createFileRoute("/_authenticated/settings/sandboxes")({
  beforeLoad: ({ context: { me, mode } }) => {
    if (!me.operations.includes("DEVELOP_MODULES") || mode === "SANDBOX") {
      throw redirect({ to: "/settings", replace: true });
    }
  },
  component: () => (
    <>
      <SandboxSettings />
      {/* One sandbox opens over the list. */}
      <Outlet />
    </>
  ),
});
