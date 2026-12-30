import type { ApolloClient } from "@apollo/client";
import { createRootRouteWithContext, Outlet, redirect, useMatch } from "@tanstack/react-router";
import { ViewerProvider } from "@getbroccoli/web-sdk/people";

import type { SessionQuery } from "@/__generated__/graphql";
import { ActingAsBanner } from "@/features/actingAs";
import { SandboxBanner } from "@/features/sandbox";
import { readSession, setupParts, setupStepPage } from "@/features/setup";
import { SIGN_OUT_CHANNEL, useReloadOnIdentityChange } from "@/lib/useIdentityChange";
import {
  AppShell,
  NavigationProgress,
  NotFoundPage,
  UnreachablePage,
  useLiveNudges,
} from "@/shell";

export interface RouterContext {
  apolloClient: ApolloClient;
}

export const Route = createRootRouteWithContext<RouterContext>()({
  // Who is signed in and how far setup is, for the gates of every route below.
  beforeLoad: async ({ context, location, preload }) => {
    // Resting the pointer on a link must not read the session: a changed one clears the cache under
    // the open page, and an unfinished setup would start. Opening the link reads it.
    if (preload && last) return last.context;
    // A public link reads no session: its visitor may have none, and nothing sends them elsewhere.
    const isPublic =
      location.pathname.startsWith(PUBLIC_LINKS) ||
      location.pathname.startsWith("/sandbox-review/");
    const session = isPublic ? PUBLIC_SESSION : await readSession(context.apolloClient);
    const routeContext = routeContextOf(session);
    const { setup } = session;
    // Another browser holds setup: this one sees only that, and only then.
    const heldElsewhere = setup.holder === "ANOTHER_DEVICE";
    if (heldElsewhere !== (location.pathname === SETUP_IN_PROGRESS)) {
      throw redirect({ to: heldElsewhere ? SETUP_IN_PROGRESS : "/", replace: true });
    }
    // The setup holder has no account yet, so sign-in and other pages lead back to setup.
    if (setup.holder === "YOU" && !location.pathname.startsWith("/setup")) {
      throw redirect({ to: setupStepPage(setup.step, routeContext.setupFlow), replace: true });
    }
    return routeContext;
  },
  component: function RootLayout() {
    // Modules' screens read the signed-in user through the web SDK.
    const { me, sandbox } = Route.useRouteContext();
    useLiveNudges(!!me);
    // Any tab, including a full-screen page, drops a session another tab signed out.
    useReloadOnIdentityChange(SIGN_OUT_CHANNEL, Boolean(me));
    // One app shell for the app's pages and a process or task page shown with navigation, so moving between
    // them keeps the menu; the routes below them check who may enter.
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
        <NavigationProgress />
        {/* The banners and the page share the window, so a shell's full height leaves room for them. */}
        <div className="flex h-dvh flex-col">
          {me && <ActingAsBanner />}
          {sandbox && <SandboxBanner name={sandbox.name} subject={me} />}
          <div className="min-h-0 flex-1">
            {withAppShell ? (
              <AppShell>
                <Outlet />
              </AppShell>
            ) : (
              <Outlet />
            )}
          </div>
        </div>
      </ViewerProvider>
    );
  },
  errorComponent: UnreachablePage,
  notFoundComponent: NotFoundPage,
});

/** The last session read, as JSON, and its route context. */
let last: { session: string; context: ReturnType<typeof contextOf> } | undefined;

/**
 * The route context of a session: the same object while the session reads the same, so screens
 * reading it don't redraw on every navigation. Each read returns a new object, so it compares JSON.
 */
function routeContextOf(session: SessionQuery) {
  const json = JSON.stringify(session);
  if (last?.session !== json) last = { session: json, context: contextOf(session) };
  return last.context;
}

function contextOf({ me, setup, enabledModules: modules }: SessionQuery) {
  const enabledModules: ReadonlySet<string> = new Set(modules.map(({ id }) => id));
  const modulePages = setupParts.partsOf(enabledModules).map(({ page }) => page);
  // Before Approve the setup step is still IMPORT and the page itself decides the path; after it,
  // no approved people means the owner starts alone.
  const fresh = setup.approvedPeopleCount === 0 && setup.step !== "IMPORT";
  return {
    me: me ?? null,
    enabledModules,
    holdsSetup: setup.holder === "YOU",
    setupStep: setup.step,
    mode: setup.mode,
    setupFlow: { mode: setup.mode, hasOwner: !!me, fresh, modulePages },
    demoExpiresAt: setup.demoExpiresAt ?? null,
    ownerSignInMethod: setup.ownerSignInMethod ?? null,
    passwordResetByEmail: setup.passwordResetByEmail,
    sandbox: setup.sandbox ?? null,
  };
}

const SETUP_IN_PROGRESS = "/setup/in-progress";

/** Where public processes' links start: `/f/<module id>/<key>`. */
const PUBLIC_LINKS = "/f/";

/** The session a public link's page gets without reading one: nobody, with setup out of the way. */
const PUBLIC_SESSION: SessionQuery = {
  enabledModules: [],
  me: null,
  setup: {
    id: "setup",
    step: "DONE",
    // Unread: a public page shows the same in both modes.
    mode: "SELF_HOSTED",
    holder: "NOBODY",
    approvedPeopleCount: 0,
    demoExpiresAt: null,
    ownerSignInMethod: null,
    passwordResetByEmail: false,
    sandbox: null,
  },
};
