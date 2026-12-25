import { createFileRoute, redirect } from "@tanstack/react-router";

import { AgentTokensPage } from "@/features/mcpAgents";

export const Route = createFileRoute("/_authenticated/settings/tokens")({
  beforeLoad: ({ context: { me } }) => {
    if (me.actingAs) throw redirect({ to: "/settings", replace: true });
  },
  component: AgentTokensPage,
});
