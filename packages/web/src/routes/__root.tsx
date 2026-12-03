import type { ApolloClient } from "@apollo/client";
import { createRootRouteWithContext, Outlet, redirect } from "@tanstack/react-router";

import { readSession, setupParts, setupStepPage } from "@/features/setup";
import { NotFoundPage, UnreachablePage } from "@/shell";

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
  component: Outlet,
  errorComponent: UnreachablePage,
  notFoundComponent: NotFoundPage,
});

const SETUP_IN_PROGRESS = "/setup/in-progress";
