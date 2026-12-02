import { CalendarBlank } from "@phosphor-icons/react";

import type { WebModule } from "@/lib/modules";

import { forgetEmployeeTimeOff } from "./cache";
import { t } from "./i18n";
import { LeaveYearNote } from "./PersonTerms/LeaveYearNote";
import { ownRulesChangeSentence } from "./PersonTerms/ownRulesHistoryText";
import { allowanceNote } from "./PersonTerms/ownRulesText";
import { clearTimeOffSetup, readTimeOffSetup } from "./SetUpTimeOff/timeOffChoice";
import { TimeOffTermsRows } from "./PersonTerms/TimeOffTermsRows";
import { useOwnRulesEdit } from "./PersonTerms/useOwnRulesEdit";
import { useTimeOffMoveFacts } from "./PersonTerms/useTimeOffMoveFacts";
import { PersonTimeOff } from "./PersonTimeOff/PersonTimeOff";
import { termsRulesChangeSentence } from "./TermsSettings/termsRulesHistoryText";
import { TermsTimeOffSection } from "./TermsSettings/TermsTimeOffSection";
import { useAnnualLeaveColumn } from "./TermsSettings/useAnnualLeaveColumn";
import { useTermsRulesEdit } from "./TermsSettings/useTermsRulesEdit";
import { useTermsTimeOffPublish } from "./TermsSettings/useTermsTimeOffPublish";
import { MyTimeOffCard } from "./Today/MyTimeOffCard";
import { WhosOutCard } from "./Today/WhosOutCard";

/** Time off in the app's menus, setup, a person's overview and Employment terms tab, terms settings, Today and agents. */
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
  agent: {
    prompts: [t("mcpAgents.prompts.balance"), t("mcpAgents.prompts.askForLeave")],
    abilities: [t("mcpAgents.ability.checkLeave"), t("mcpAgents.ability.askForDaysOff")],
    change: t("mcpAgents.connected.askForLeave"),
    writePromise: t("mcpAgents.allow.asksForLeave"),
    toolLabels: {
      my_leave_balance: t("mcpAgents.activity.myLeaveBalance"),
      preview_leave: t("mcpAgents.activity.previewLeave"),
      request_leave: t("mcpAgents.activity.requestLeave"),
    },
  },
  setup: {
    finishInput: () => ({ timeOff: readTimeOffSetup().timeOff ?? null }),
    forget: clearTimeOffSetup,
  },
  today: { Main: WhosOutCard, Side: MyTimeOffCard },
  employeeHistory: { fields: ["timeOff.*"], changedAs: ownRulesChangeSentence },
  termsSettings: {
    useEdit: useTermsRulesEdit,
    Section: TermsTimeOffSection,
    listColumn: { header: t("terms.column.annualLeave"), useValues: useAnnualLeaveColumn },
    usePublish: useTermsTimeOffPublish,
    historyChangedAs: termsRulesChangeSentence,
  },
};
