import { createFileRoute, notFound } from "@tanstack/react-router";

import { ModuleOptionsSettings, readModuleOptionsPages } from "@/features/settings";

export const Route = createFileRoute("/_authenticated/settings/modules/$moduleId")({
  beforeLoad: async ({ context: { apolloClient }, params: { moduleId } }) => {
    const pages = await readModuleOptionsPages(apolloClient);
    if (!pages.some(({ id }) => id === moduleId)) throw notFound();
  },
  component: function ModuleOptionsPage() {
    const { moduleId } = Route.useParams();
    return <ModuleOptionsSettings moduleId={moduleId} />;
  },
});
