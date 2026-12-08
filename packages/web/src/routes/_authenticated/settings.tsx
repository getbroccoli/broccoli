import { createFileRoute, Outlet, redirect } from "@tanstack/react-router";

import { readModuleOptionsPages } from "@/features/settings";
import { t } from "@/i18n";
import { PageHeader } from "@/shell";

/**
 * The instance settings, for admins, one section per page; a holder of a profile a module names
 * sees only that module's page.
 */
export const Route = createFileRoute("/_authenticated/settings")({
  beforeLoad: async ({ context: { me, apolloClient }, location }) => {
    if (me.operations.includes("MANAGE_WORKSPACE")) return;
    const [first] = await readModuleOptionsPages(apolloClient);
    if (!first) throw redirect({ to: "/", replace: true });
    if (!location.pathname.startsWith("/settings/modules/")) {
      throw redirect({
        to: "/settings/modules/$moduleId",
        params: { moduleId: first },
        replace: true,
      });
    }
  },
  component: () => (
    <>
      <PageHeader title={t("settings.title")} />
      <Outlet />
    </>
  ),
});
