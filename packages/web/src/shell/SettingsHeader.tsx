import { Link, useLocation } from "@tanstack/react-router";
import { Tabs, TabsList, TabsTab } from "@getbroccoli/web-sdk/ui";

import { t } from "@/i18n";

import { PageHeader } from "./PageHeader";
import { openSettingsEntry } from "./settingsMenu";
import { useSettingsMenu } from "./useSettingsMenu";

/**
 * The Settings header: the open menu entry's name, with its pages as tabs. An item page opens as a
 * sheet over its section, so it shows its section's header.
 */
export function SettingsHeader() {
  const pathname = useLocation({ select: ({ pathname }) => pathname });
  const open = openSettingsEntry(useSettingsMenu(), pathname);
  if (OWN_HEADER.test(pathname)) return null;
  if (!open) return <PageHeader title={t("settings.title")} />;
  const { entry, page } = open;
  if (entry.pages.length === 1) return <PageHeader title={entry.label} />;
  return (
    <PageHeader
      title={entry.label}
      openTab={page.label}
      tabs={
        <Tabs value={page.to}>
          <TabsList aria-label={entry.label}>
            {entry.pages.map(({ to, label }) => (
              <TabsTab key={to} value={to} nativeButton={false} render={<Link to={to} />}>
                {label}
              </TabsTab>
            ))}
          </TabsList>
        </Tabs>
      }
    />
  );
}

/** A permission profile's, a process's and the tokens page show their own header, with tabs or actions. */
const OWN_HEADER = /^\/settings\/(permissions\/|processes\/|tokens$)/;
