import type { ApolloClient } from "@apollo/client";
import { createRootRouteWithContext, Outlet, redirect, useMatch } from "@tanstack/react-router";
import { ViewerProvider } from "@broccoli/web-sdk/people";

import { AgentCallBubbles } from "@/features/mcpAgents";
import { readSession, setupParts, setupStepPage } from "@/features/setup";
import { AppShell, NotFoundPage, UnreachablePage } from "@/shell";

export interface RouterContext {
  apolloClient: ApolloClient;
}

export const Route = createRootRouteWithContext<RouterContext>()({
  // Who is signed in and how far setup is, for the gates of every route below.
  beforeLoad: async ({ context, location }) => {
    const { me, setup, enabledModules: modules } = await readSession(context.apolloClient);
    const enabledModules: ReadonlySet<string> = new Set(modules.map(({ id }) => id));
    const modulePages = setupParts.partsOf(enabledModules).map(({ page }) => page);
    const setupFlow = { mode: setup.mode, hasOwner: !!me, modulePages };
    // Another browser holds setup: this one sees only that, and only then.
    const heldElsewhere = setup.holder === "ANOTHER_DEVICE";
    if (heldElsewhere !== (location.pathname === SETUP_IN_PROGRESS)) {
      throw redirect({ to: heldElsewhere ? SETUP_IN_PROGRESS : "/", replace: true });
    }
    // The setup holder has no account yet, so sign-in and other pages lead back to setup.
    if (setup.holder === "YOU" && !location.pathname.startsWith("/setup")) {
      throw redirect({ to: setupStepPage(setup.step, setupFlow), replace: true });
    }
    return {
      me: me ?? null,
      enabledModules,
      holdsSetup: setup.holder === "YOU",
      setupStep: setup.step,
      mode: setup.mode,
      setupFlow,
      demoExpiresAt: setup.demoExpiresAt ?? null,
      ownerSignInMethod: setup.ownerSignInMethod ?? null,
      passwordResetByEmail: setup.passwordResetByEmail,
    };
  },
  component: function RootLayout() {
    // Modules' screens read the signed-in user through the web SDK.
    const { me } = Route.useRouteContext();
    // One app shell for the app's pages and a process or task page shown with navigation, so moving between
    // them keeps the menu and its live agent stream; the routes below them check who may enter.
    const app = useMatch({ from: "/_authenticated", shouldThrow: false });
    const process = useMatch({
      from: "/apps/$moduleId/$processKey/{-$recordId}",
      shouldThrow: false,
    });
    const taskPage = useMatch({ from: "/tasks/$taskId/page", shouldThrow: false });
    const layout = process?.loaderData ?? taskPage?.loaderData?.process.layout;
    // Only for a signed-in user, whatever the match: the gates below send anyone else elsewhere.
    const withAppShell = !!me && (!!app || layout === "WITH_NAVIGATION");
    return (
      <ViewerProvider value={me}>
        {withAppShell ? (
          <AppShell agentActivity={<AgentCallBubbles />}>
            <Outlet />
          </AppShell>
        ) : (
          <Outlet />
        )}
      </ViewerProvider>
    );
  },
  errorComponent: UnreachablePage,
  notFoundComponent: NotFoundPage,
});

const SETUP_IN_PROGRESS = "/setup/in-progress";
