import {
  defineWebModule,
  type WebModuleDefinition,
  type WebModulePage,
} from "@getbroccoli/web-sdk/module";
import { lazyRouteComponent } from "@getbroccoli/web-sdk/router";
import { Receipt } from "@phosphor-icons/react";
import { lazy } from "react";

import { broccoli } from "../package.json";
import introspection from "./__generated__/possible-types";
import { connectionTypes, typePolicies } from "./__generated__/type-policies";

import { forgetExpenseLists } from "./cache";
import { expensesSearch } from "./expensesSearch";
import { expensesSettingsSearch } from "./expensesSettingsSearch";
import { t } from "./i18n";
import { managementSearch } from "./managementSearch";
import { UnpaidClaimsWarning } from "./UnpaidClaimsWarning";

/**
 * Expenses' pages, loaded when one opens. The app types its router from them, and the parts' links
 * are typed by that router, so the definition below declares its type instead of inferring it.
 */
const expensesPages = [
  {
    frame: "app",
    path: "/expenses",
    validateSearch: expensesSearch,
    component: lazyRouteComponent(() => import("./ExpensesPage/ExpensesPage"), "ExpensesPage"),
  },
  {
    frame: "app",
    path: "/expenses/$expenseId",
    component: lazyRouteComponent(() => import("./ExpensePage/ExpensePage"), "ExpensePage"),
  },
  {
    frame: "app",
    path: "/expenses/claims/$claimId",
    component: lazyRouteComponent(() => import("./ClaimPage/ClaimPage"), "ClaimPage"),
  },
  {
    frame: "app",
    path: "/management/expenses",
    validateSearch: managementSearch,
    component: lazyRouteComponent(
      () => import("./Management/ManagementExpensesPage"),
      "ManagementExpensesPage",
    ),
  },
  {
    frame: "settings",
    path: "/expenses",
    validateSearch: expensesSettingsSearch,
    component: lazyRouteComponent(
      () => import("./Settings/ExpensesSettingsPage"),
      "ExpensesSettingsPage",
    ),
  },
] as const satisfies readonly WebModulePage[];

const EXPENSES = "expenses";

/** Expenses' pages and menus: everyone's own expenses and claims, and its categories in Settings. */
export const expensesWebModule: WebModuleDefinition<typeof expensesPages> = defineWebModule({
  id: EXPENSES,
  webSdkRange: broccoli.webSdk,
  parts: {
    appMenu: [
      { to: "/expenses", label: t("nav.expenses"), icon: Receipt },
      {
        to: "/management/expenses",
        label: t("nav.expenses"),
        icon: Receipt,
        section: "MANAGEMENT",
        requiresProfile: "expenses.FINANCE",
      },
    ],
    settingsMenu: [
      {
        to: "/settings/expenses",
        label: t("settings.expenses.title"),
        operation: `${EXPENSES}.MANAGE_SETTINGS`,
      },
    ],
    personRemoval: UnpaidClaimsWarning,
    agent: {
      toolLabels: {
        expenses_list_categories: t("agent.listCategories"),
        expenses_list_my_expenses: t("agent.listMyExpenses"),
        expenses_list_my_claims: t("agent.listMyClaims"),
        expenses_read_claim: t("agent.readClaim"),
        expenses_add_expense: t("agent.addExpense"),
        expenses_add_mileage: t("agent.addMileage"),
        expenses_attach_file: t("agent.attachFile"),
        expenses_claim_expenses: t("agent.claimExpenses"),
      },
    },
    personCache: (cache) => forgetExpenseLists(cache),
    approvalPreviews: [
      {
        recordType: "expenses.Expense",
        component: lazy(async () => ({
          default: (await import("./ExpensePage/ExpenseApprovalPreview")).ExpenseApprovalPreview,
        })),
      },
    ],
  },
  pages: expensesPages,
  cache: { possibleTypes: introspection.possibleTypes, typePolicies, connectionTypes },
});
