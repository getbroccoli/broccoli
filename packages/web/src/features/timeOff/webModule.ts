import { CalendarBlank } from "@phosphor-icons/react";

import type { WebModule } from "@/lib/modules";

import { forgetPersonTimeOff } from "./cache";
import { t } from "./i18n";
import { PersonTimeOff } from "./PersonTimeOff/PersonTimeOff";

/** Time off in the app's menus and in a person's overview. */
export const timeOffWebModule: WebModule = {
  id: "timeOff",
  appNav: [{ to: "/time-off", label: t("nav.timeOff"), icon: CalendarBlank }],
  settingsNav: [{ to: "/settings/time-off", label: t("settings.timeOff.title") }],
  employeeOverview: PersonTimeOff,
  forgetEmployee: forgetPersonTimeOff,
};
