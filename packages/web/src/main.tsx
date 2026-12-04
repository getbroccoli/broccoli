import "./styles.css";

import { ApolloProvider } from "@apollo/client/react";
import { TaskActionsProvider } from "@broccoli/web-sdk/tasks";
import { createRouter, RouterProvider } from "@tanstack/react-router";
import { StrictMode } from "react";
import { createRoot } from "react-dom/client";

import { createApolloClient } from "./apollo";
import { useTaskActions } from "./features/tasks";
import { moduleCaches, routeTree } from "./modules";

// The client tells the router to re-check the session when the API refuses a request
// for want of one; the gates then send the user to sign in.
const apolloClient = createApolloClient({
  onUnauthenticated: () => void router.invalidate(),
  moduleCaches,
});
const router = createRouter({ routeTree, context: { apolloClient } });

// A page restored from the back-forward cache skips loading, so check the session again:
// Back after signing out must not show the signed-in page.
window.addEventListener("pageshow", (event) => {
  if (event.persisted) {
    void router.invalidate();
  }
});

declare module "@tanstack/react-router" {
  interface Register {
    router: typeof router;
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
        <RouterProvider router={router} />
      </TaskActionsProvider>
    </ApolloProvider>
  </StrictMode>,
);
