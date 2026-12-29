import { createFileRoute, redirect } from "@tanstack/react-router";

import { WorkspaceSettings } from "@/features/settings";

/** The workspace settings, for admins; the danger zone within them stays owner only. */
export const Route = createFileRoute("/_authenticated/settings/workspace")({
  beforeLoad: ({ context: { me } }) => {
    if (!me.operations.includes("MANAGE_WORKSPACE")) {
      throw redirect({ to: "/settings", replace: true });
    }
  },
  component: WorkspaceSettings,
});
