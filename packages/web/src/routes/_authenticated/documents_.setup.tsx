import { createFileRoute, redirect } from "@tanstack/react-router";

import { DocumentSetupPage, readDocumentSetup } from "@/features/documents";

export const Route = createFileRoute("/_authenticated/documents_/setup")({
  loader: async ({ context }) => {
    const setup = await readDocumentSetup(context.apolloClient);
    if (setup.isSetUp || !setup.canSetUp) throw redirect({ to: "/documents", replace: true });
    return setup;
  },
  component: function DocumentSetupRoute() {
    return <DocumentSetupPage suggestions={Route.useLoaderData().suggestions} />;
  },
});
