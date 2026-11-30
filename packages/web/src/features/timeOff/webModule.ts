import { CalendarBlank } from "@phosphor-icons/react";

import type { WebModule } from "@/lib/modules";

import { t } from "./i18n";

/** Time off in the app's menus. */
export const timeOffWebModule: WebModule = {
  id: "timeOff",
  appNav: [{ to: "/time-off", label: t("nav.timeOff"), icon: CalendarBlank }],
  settingsNav: [{ to: "/settings/time-off", label: t("settings.timeOff.title") }],
};
