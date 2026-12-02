import { CalendarBlank } from "@phosphor-icons/react";

import type { WebModule } from "@/lib/modules";

import { forgetEmployeeTimeOff } from "./cache";
import { t } from "./i18n";
import { LeaveYearNote } from "./PersonTerms/LeaveYearNote";
import { ownRulesChangeSentence } from "./PersonTerms/ownRulesHistoryText";
import { allowanceNote } from "./PersonTerms/ownRulesText";
import { TimeOffTermsRows } from "./PersonTerms/TimeOffTermsRows";
import { useOwnRulesEdit } from "./PersonTerms/useOwnRulesEdit";
import { useTimeOffMoveFacts } from "./PersonTerms/useTimeOffMoveFacts";
import { PersonTimeOff } from "./PersonTimeOff/PersonTimeOff";

/** Time off in the app's menus, a person's overview and their Employment terms tab. */
export const timeOffWebModule: WebModule = {
  id: "timeOff",
  appNav: [{ to: "/time-off", label: t("nav.timeOff"), icon: CalendarBlank }],
  settingsNav: [{ to: "/settings/time-off", label: t("settings.timeOff.title") }],
  employeeOverview: PersonTimeOff,
  forgetEmployee: forgetEmployeeTimeOff,
  employmentTerms: {
    useEdit: useOwnRulesEdit,
    Rows: TimeOffTermsRows,
    Note: LeaveYearNote,
    useMoveFacts: useTimeOffMoveFacts,
    saveNote: allowanceNote,
  },
  employeeHistory: { fields: ["timeOff.*"], changedAs: ownRulesChangeSentence },
};
