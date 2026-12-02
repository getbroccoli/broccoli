import { CalendarBlank } from "@phosphor-icons/react";

import {
  employmentTermsParts,
  personCacheParts,
  personHistoryParts,
  personOverviewParts,
} from "@/features/employees";
import { agentParts } from "@/features/mcpAgents";
import { historyCauses } from "@/features/records";
import { termsSettingsParts } from "@/features/settings";
import { setupParts } from "@/features/setup";
import { todayCards } from "@/features/today";
import { appMenuItems, settingsMenuItems } from "@/shell";

import { forgetEmployeeTimeOff } from "./cache";
import { t } from "./i18n";
import { LeaveYearNote } from "./PersonTerms/LeaveYearNote";
import { ownRulesChangeSentence } from "./PersonTerms/ownRulesHistoryText";
import { allowanceNote } from "./PersonTerms/ownRulesText";
import {
  clearTimeOffSetup,
  lowerCaseTimeOff,
  readTimeOffSetup,
} from "./SetUpTimeOff/timeOffChoice";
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

/** Adds time off to the app's menus, setup, a person's panel, terms settings, Today and agents. */
export function registerTimeOff(): void {
  appMenuItems.add(ID, [{ to: "/time-off", label: t("nav.timeOff"), icon: CalendarBlank }]);
  settingsMenuItems.add(ID, [{ to: "/settings/time-off", label: t("settings.timeOff.title") }]);
  personOverviewParts.add(ID, PersonTimeOff);
  personCacheParts.add(ID, forgetEmployeeTimeOff);
  personHistoryParts.add(ID, { fields: ["timeOff.*"], changedAs: ownRulesChangeSentence });
  employmentTermsParts.add(ID, {
    useEdit: useOwnRulesEdit,
    Rows: TimeOffTermsRows,
    Note: LeaveYearNote,
    useMoveFacts: useTimeOffMoveFacts,
    saveNote: allowanceNote,
  });
  termsSettingsParts.add(ID, {
    useEdit: useTermsRulesEdit,
    Section: TermsTimeOffSection,
    listColumn: { header: t("terms.column.annualLeave"), useValues: useAnnualLeaveColumn },
    usePublish: useTermsTimeOffPublish,
    historyChangedAs: termsRulesChangeSentence,
  });
  historyCauses.add(ID, { TIME_OFF_TURNED_ON: t("records.history.cause.timeOffTurnedOn") });
  todayCards.add(ID, { Main: WhosOutCard, Side: MyTimeOffCard });
  setupParts.add(ID, {
    page: { id: ID, title: t("setup.timeOff.step"), path: "/setup/time-off" },
    finishInput: () => ({ timeOff: readTimeOffSetup().timeOff ?? null }),
    ownerInput: () => {
      const choice = readTimeOffSetup().timeOff;
      return { timeOff: choice ? lowerCaseTimeOff(choice) : null };
    },
    forget: clearTimeOffSetup,
  });
  agentParts.add(ID, {
    prompts: [t("mcpAgents.prompts.balance"), t("mcpAgents.prompts.askForLeave")],
    abilities: [t("mcpAgents.ability.checkLeave"), t("mcpAgents.ability.askForDaysOff")],
    change: t("mcpAgents.connected.askForLeave"),
    writePromise: t("mcpAgents.allow.asksForLeave"),
    toolLabels: {
      my_leave_balance: t("mcpAgents.activity.myLeaveBalance"),
      preview_leave: t("mcpAgents.activity.previewLeave"),
      request_leave: t("mcpAgents.activity.requestLeave"),
    },
  });
}

/** The API module's id, as `enabledModules` names it. */
const ID = "timeOff";
