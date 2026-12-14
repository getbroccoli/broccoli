import { createFileRoute, redirect } from "@tanstack/react-router";

import { ModulesSettings } from "@/features/settings";

export const Route = createFileRoute("/_authenticated/settings/modules/")({
  beforeLoad: ({ context: { me } }) => {
    if (!me.operations.includes("TURN_MODULES_ON_AND_OFF"))
      throw redirect({ to: "/settings", replace: true });
  },
  component: ModulesSettings,
});
