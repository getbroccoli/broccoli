import { createFileRoute, redirect } from "@tanstack/react-router";

import { DocumentSetupPage, readDocumentSetup } from "@/features/documents";
import { requireFinishedSetup } from "@/features/setup";

/** The documents setup fills the page, so it sits beside the app's routes, outside the app shell. */
export const Route = createFileRoute("/documents/setup")({
  beforeLoad: (gate) => ({ me: requireFinishedSetup(gate) }),
  loader: async ({ context }) => {
    const setup = await readDocumentSetup(context.apolloClient);
    if (setup.isSetUp || !setup.canSetUp) throw redirect({ to: "/documents", replace: true });
    return setup;
  },
  component: function DocumentSetupRoute() {
    return <DocumentSetupPage suggestions={Route.useLoaderData().suggestions} />;
  },
});
