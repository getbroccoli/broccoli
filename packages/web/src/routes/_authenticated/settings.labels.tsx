import { createFileRoute, redirect } from "@tanstack/react-router";

import { LabelSettings } from "@/features/settings";

export const Route = createFileRoute("/_authenticated/settings/labels")({
  beforeLoad: ({ context: { me } }) => {
    if (!me.operations.includes("MANAGE_LABELS"))
      throw redirect({ to: "/settings", replace: true });
  },
  component: LabelSettings,
});
