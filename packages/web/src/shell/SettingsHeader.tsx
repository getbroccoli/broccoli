import { useLocation } from "@tanstack/react-router";

import { t } from "@/i18n";

import { BUILT_IN_SETTINGS_ITEMS } from "./LeftNav";
import { settingsMenuItems } from "./moduleMenus";
import { PageHeader } from "./PageHeader";

/** The Settings header; an item page, such as one set of terms, links back to its section. */
export function SettingsHeader() {
  const pathname = useLocation({ select: ({ pathname }) => pathname.replace(/\/+$/, "") });
  const moduleItems = settingsMenuItems.useParts().flat();
  // The section is the entry whose path is the longest prefix of an item page's path.
  const section = [...BUILT_IN_SETTINGS_ITEMS, ...moduleItems]
    .filter(({ to }) => pathname.startsWith(`${to}/`))
    .sort((a, b) => String(b.to).length - String(a.to).length)[0];
  const trail = section ? [{ label: section.label, to: String(section.to) }] : undefined;
  return <PageHeader title={t("settings.title")} trail={trail} />;
}
