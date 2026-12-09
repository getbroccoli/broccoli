import { createFileRoute, Outlet, redirect } from "@tanstack/react-router";

import { readAllowedSettingsPaths } from "@/features/settings";
import { t } from "@/i18n";
import { PageHeader, settingsMenuItems } from "@/shell";

/** Where Settings opens, which its index sends on to the first page the person may open. */
const SETTINGS_INDEX = "/settings";

/**
 * The instance settings, one section per page; without workspace settings, only the pages the
 * person's operations open.
 */
export const Route = createFileRoute("/_authenticated/settings")({
  beforeLoad: async ({ context: { me, apolloClient, enabledModules }, location }) => {
    if (me.operations.includes("MANAGE_WORKSPACE")) return;
    const pathname = location.pathname.replace(/\/+$/, "");
    // The index sends the person on to the first page they may open.
    if (pathname === SETTINGS_INDEX) return;
    const allowed = await readAllowedSettingsPaths(
      apolloClient,
      me,
      settingsMenuItems.partsOf(enabledModules).flat(),
      Boolean(me.actingAs),
    );
    if (allowed.some((path) => opensPath(pathname, path))) return;
    throw redirect({ to: allowed[0] ?? "/", replace: true });
  },
  component: () => (
    <>
      <PageHeader title={t("settings.title")} />
      <Outlet />
    </>
  ),
});

/** Whether the open page is that path or one inside it, such as one set of terms. */
function opensPath(pathname: string, path: string): boolean {
  return pathname === path || pathname.startsWith(`${path}/`);
}
