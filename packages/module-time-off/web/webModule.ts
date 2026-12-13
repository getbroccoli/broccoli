import {
  defineWebModule,
  type WebModuleDefinition,
  type WebModulePage,
} from "@getbroccoli/web-sdk/module";
import { lazyRouteComponent, stripSearchParams } from "@getbroccoli/web-sdk/router";
import {
  DEFAULT_SETUP_INVITE_SEARCH,
  parseSetupInviteSearch,
  type SetupInviteSearch,
} from "@getbroccoli/web-sdk/setup";
import { CalendarBlank } from "@phosphor-icons/react";

// eslint-disable-next-line boundaries/no-unknown-dependencies -- the package's own metadata, outside its source folders.
import { broccoli } from "../package.json";
import introspection from "./__generated__/possible-types";
import { connectionTypes, typePolicies } from "./__generated__/type-policies";

import { forgetEmployeeTimeOff } from "./cache";
import { t } from "./i18n";
import { LeaveYearNote } from "./PersonTerms/LeaveYearNote";
import { ownRulesChangeSentence } from "./PersonTerms/ownRulesHistoryText";
import { allowanceNote } from "./PersonTerms/ownRulesText";
import { defaultTimeOffChoice } from "./SetUpTimeOff/defaultTimeOffChoice";
import { clearTimeOffSetup, readTimeOffSetup } from "./SetUpTimeOff/timeOffChoice";
import { timeOffSearch } from "./timeOffSearch";
import { TimeOffTermsRows } from "./PersonTerms/TimeOffTermsRows";
import { useOwnRulesEdit } from "./PersonTerms/useOwnRulesEdit";
import { useTimeOffMoveFacts } from "./PersonTerms/useTimeOffMoveFacts";
import { PersonTimeOff, usePersonTimeOffShown } from "./PersonTimeOff/PersonTimeOff";
import { termsRulesChangeSentence } from "./TermsSettings/termsRulesHistoryText";
import { TermsTimeOffSection } from "./TermsSettings/TermsTimeOffSection";
import { useAnnualLeaveColumn } from "./TermsSettings/useAnnualLeaveColumn";
import { useTermsRulesEdit } from "./TermsSettings/useTermsRulesEdit";
import { useTermsTimeOffPublish } from "./TermsSettings/useTermsTimeOffPublish";
import { MyTimeOffCard } from "./Today/MyTimeOffCard";
import { WhosOutCard } from "./Today/WhosOutCard";

/**
 * Time off's pages, loaded when one opens. The app types its router from them, and the parts' links
 * are typed by that router, so the definition below declares its type instead of inferring it.
 */
const timeOffPages = [
  {
    frame: "app",
    path: "/time-off",
    validateSearch: timeOffSearch,
    component: lazyRouteComponent(() => import("./TimeOffPage"), "TimeOffPage"),
  },
  {
    frame: "settings",
    path: "/time-off",
    component: lazyRouteComponent(
      () => import("./TimeOffSettings/TimeOffSettingsPage"),
      "TimeOffSettingsPage",
    ),
    children: [
      {
        path: "/$timeOffTypeId",
        component: lazyRouteComponent(
          () => import("./TimeOffSettings/TimeOffTypeStackPage"),
          "TimeOffTypeStackPage",
        ),
      },
    ],
  },
  {
    frame: "setup",
    path: "/time-off",
    validateSearch: parseSetupInviteSearch,
    search: { middlewares: [stripSearchParams<SetupInviteSearch>(DEFAULT_SETUP_INVITE_SEARCH)] },
    component: lazyRouteComponent(
      () => import("./SetUpTimeOff/TimeOffStepPage"),
      "TimeOffStepPage",
    ),
  },
] as const satisfies readonly WebModulePage[];

const TIME_OFF = "timeOff";

/** The operation its Settings menu entry, its settings page and its side of terms need. */
const MANAGE_SETTINGS = `${TIME_OFF}.MANAGE_SETTINGS`;

/** Time off's pages, menus, setup, a person's panel, terms settings, Today cards and agent texts. */
export const timeOffWebModule: WebModuleDefinition<typeof timeOffPages> = defineWebModule({
  id: TIME_OFF,
  webSdkRange: broccoli.webSdk,
  parts: {
    appMenu: [{ to: "/time-off", label: t("nav.timeOff"), icon: CalendarBlank }],
    settingsMenu: [
      { to: "/settings/time-off", label: t("settings.timeOff.title"), operation: MANAGE_SETTINGS },
    ],
    personTabs: [
      {
        id: "timeOff",
        label: t("people.panel.tab.timeOff"),
        useShown: usePersonTimeOffShown,
        Component: PersonTimeOff,
      },
    ],
    personCache: forgetEmployeeTimeOff,
    personHistory: { fields: ["timeOff.*"], changedAs: ownRulesChangeSentence },
    employmentTerms: {
      useEdit: useOwnRulesEdit,
      Rows: TimeOffTermsRows,
      Note: LeaveYearNote,
      useMoveFacts: useTimeOffMoveFacts,
      saveNote: allowanceNote,
    },
    termsSettings: {
      operation: MANAGE_SETTINGS,
      useEdit: useTermsRulesEdit,
      Section: TermsTimeOffSection,
      listColumn: { header: t("terms.column.annualLeave"), useValues: useAnnualLeaveColumn },
      usePublish: useTermsTimeOffPublish,
      historyChangedAs: termsRulesChangeSentence,
    },
    historyCauses: { TIME_OFF_TURNED_ON: t("records.history.cause.timeOffTurnedOn") },
    today: { Main: WhosOutCard, Side: MyTimeOffCard },
    setup: {
      page: { id: "timeOff", title: t("setup.timeOff.step"), path: "/setup/time-off" },
      finishInput: () => ({ timeOff: readTimeOffSetup().timeOff ?? null }),
      // A fresh company skips this page: its owner gets the defaults instead of nothing.
      freshFinishInput: () => ({ timeOff: defaultTimeOffChoice() }),
      forget: clearTimeOffSetup,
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
  },
  pages: timeOffPages,
  cache: { possibleTypes: introspection.possibleTypes, typePolicies, connectionTypes },
});
