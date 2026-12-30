import "./styles.css";

import { ApolloProvider } from "@apollo/client/react";
import { AppRecordListProvider, RecordImportSheetProvider } from "@getbroccoli/web-sdk/records";
import { TaskActionsProvider } from "@getbroccoli/web-sdk/tasks";
import { createRouter, RouterProvider } from "@tanstack/react-router";
import { StrictMode } from "react";
import { createRoot } from "react-dom/client";

import { createApolloClient, forgetSession, LiveTables } from "./apollo";
import { forgetAppPagesOnRecordChange } from "./features/appPages";
import { appRecordLists } from "./features/pageView";
import { useRecordImportSheet } from "./features/recordImport";
import { useTaskActions } from "./features/tasks";
import { loadPackagedWebModules, removeLeftOutStylesheets } from "./modulePackages";
import { composeWebModules } from "./modules";
import { parseAppSearch } from "./parseAppSearch";

// Sandbox runs refuse service workers.
if (
  import.meta.env.PROD &&
  "serviceWorker" in navigator &&
  !document.querySelector('meta[name="broccoli-sandbox"]')
) {
  void navigator.serviceWorker.register("/sw.js").catch(() => {
    console.warn("Could not register the updating page service worker.");
  });
}

// Package caches and pages must be known before the one-shot client and router are created.
const { routeTree, moduleCaches } = composeWebModules(await loadPackagedWebModules());
removeLeftOutStylesheets();
forgetAppPagesOnRecordChange();
// The client tells the router to re-check the session when the API refuses a request
// for want of one; the gates then send the user to sign in.
const apolloClient = createApolloClient({
  onUnauthenticated: () => void router.invalidate(),
  moduleCaches,
});
const router = createRouter({
  routeTree,
  context: { apolloClient },
  parseSearch: parseAppSearch,
  // A screen's code and its loader's reads start once the pointer rests on its link.
  defaultPreload: "intent",
  // Opening it asks the loader again, which Apollo answers unless a live change came in between.
  defaultPreloadStaleTime: 0,
});

// A page restored from the back-forward cache skips loading, so check the session again:
// Back after signing out must not show the signed-in page. A public link reads no session, and
// loading it again would open a new run over the visitor's restored answers.
window.addEventListener("pageshow", (event) => {
  const isPublic = router.state.matches.some(
    ({ routeId }) => routeId === "/f/$moduleId/$processKey",
  );
  if (event.persisted && !isPublic) {
    forgetSession();
    void router.invalidate();
  }
});
// Access may have changed while the tab was hidden, so the next navigation reads the session again.
document.addEventListener("visibilitychange", () => {
  if (document.visibilityState === "visible") forgetSession();
});

declare module "@tanstack/react-router" {
  interface Register {
    router: typeof router;
  }
  interface HistoryState {
    /** The path of the page this one was opened from, for the breadcrumb that leads back to it. */
    openedFrom?: string;
  }
}

const rootElement = document.getElementById("root");
if (!rootElement) {
  throw new Error("Missing #root element in index.html");
}

createRoot(rootElement).render(
  <StrictMode>
    <ApolloProvider client={apolloClient}>
      {/* A module's task decision runs the app's own mark-done, one run per decision shown. */}
      <TaskActionsProvider value={useTaskActions}>
        <RecordImportSheetProvider value={useRecordImportSheet}>
          <AppRecordListProvider value={appRecordLists}>
            <LiveTables>
              <RouterProvider router={router} />
            </LiveTables>
          </AppRecordListProvider>
        </RecordImportSheetProvider>
      </TaskActionsProvider>
    </ApolloProvider>
  </StrictMode>,
);
