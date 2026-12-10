import { useQuery } from "@apollo/client/react";
import { useLocation } from "@tanstack/react-router";

import { ModuleOptionsSettingsDocument } from "@/__generated__/graphql";
import { t } from "@/i18n";

import { BUILT_IN_SETTINGS_ITEMS } from "./LeftNav";
import { settingsMenuItems } from "./moduleMenus";
import { PageHeader } from "./PageHeader";

const MODULES_PATH = "/settings/modules/";

/**
 * The Settings header: the open section's name under a `Settings` crumb. An item page opens as a
 * sheet over its section, so it shows its section's header and no trail of its own.
 */
export function SettingsHeader() {
  const pathname = useLocation({ select: ({ pathname }) => pathname.replace(/\/+$/, "") });
  const moduleItems = settingsMenuItems.useParts().flat();
  const modules = useQuery(ModuleOptionsSettingsDocument, { fetchPolicy: "cache-first" }).data
    ?.moduleOptions;
  const inside = (path: string) => pathname === path || pathname.startsWith(`${path}/`);
  const section =
    [...BUILT_IN_SETTINGS_ITEMS, ...moduleItems].find(({ to }) => inside(String(to)))?.label ??
    modules?.find(({ id }) => pathname.startsWith(`${MODULES_PATH}${id}`))?.label;
  // A permission profile's page shows its own header, which carries its tabs.
  if (pathname.startsWith("/settings/permissions/")) return null;
  return section ? (
    <PageHeader title={section} trail={[{ label: t("settings.title"), to: "/settings" }]} />
  ) : (
    <PageHeader title={t("settings.title")} />
  );
}
