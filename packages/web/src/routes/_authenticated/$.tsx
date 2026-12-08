import { createFileRoute } from "@tanstack/react-router";

import { AppPage, readAppPage } from "@/features/appPages";

/** Any other address: a module's app page there, or not found. */
export const Route = createFileRoute("/_authenticated/$")({
  loader: ({ context, location }) => readAppPage(context.apolloClient, location.pathname),
  component: function AppPageRoute() {
    const page = Route.useLoaderData();
    // A new key per address, so a refusal shown on one page is gone on the next.
    return <AppPage key={page.id} page={page} />;
  },
});
