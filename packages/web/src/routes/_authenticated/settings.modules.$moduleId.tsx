import { createFileRoute, notFound } from "@tanstack/react-router";

import { ModuleOptionsSettings, readModuleOptionsPages } from "@/features/settings";

export const Route = createFileRoute("/_authenticated/settings/modules/$moduleId")({
  beforeLoad: async ({ context: { apolloClient }, params: { moduleId } }) => {
    const pages = await readModuleOptionsPages(apolloClient);
    // eslint-disable-next-line @typescript-eslint/only-throw-error -- TanStack Router's not-found signal is a plain object.
    if (!pages.some(({ id }) => id === moduleId)) throw notFound();
  },
  component: function ModuleOptionsPage() {
    const { moduleId } = Route.useParams();
    return <ModuleOptionsSettings moduleId={moduleId} />;
  },
});
