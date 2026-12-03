import { ViewerProvider } from "@broccoli/web-sdk/people";
import { createFileRoute, Outlet } from "@tanstack/react-router";

import { AgentCallBubbles } from "@/features/mcpAgents";
import { requireFinishedSetup } from "@/features/setup";
import { AppShell } from "@/shell";

/**
 * The auth gate: pages under it need a signed-in user and finished setup, and render in
 * the app shell.
 */
export const Route = createFileRoute("/_authenticated")({
  beforeLoad: (gate) => ({ me: requireFinishedSetup(gate) }),
  component: function AuthenticatedLayout() {
    // Modules' screens read the signed-in user through the web SDK.
    const { me } = Route.useRouteContext();
    return (
      <ViewerProvider value={me}>
        <AppShell agentActivity={<AgentCallBubbles />}>
          <Outlet />
        </AppShell>
      </ViewerProvider>
    );
  },
});
