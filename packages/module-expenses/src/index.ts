import type { BeforeCommitHandler } from "@getbroccoli/sdk/db";
import { defineModule } from "@getbroccoli/sdk/module";
import type { ModulePermissions, SecurityContext } from "@getbroccoli/sdk/security";

import packageJson from "../package.json" with { type: "json" };

import { expenseAgentTools } from "./agent";
import {
  accountingExports,
  CLAIM,
  claimPaidEmail,
  createCategoryService,
  createClaimLineExport,
  createClaimService,
  createExpenseCheckService,
  createExpenseService,
  createExpensesHandle,
  createExportSettingsService,
  createOwnTotalsService,
  createPayoutService,
  createSettingsService,
  EXPENSE,
  EXPENSE_RECORD_TYPE,
  expenseRecordType,
  expenseApprovalDetails,
  expenseSentBackEmail,
  expensesDemo,
  expensesRecordTypes,
  type ExpensesDependencies,
  type ExpensesHandle,
  FINANCE_PROFILE,
  applyReceiptReads,
  createSameReceiptService,
  finishClaimApprovals,
  moveClaimsToNewManager,
  MANAGE_SETTINGS,
  PAYROLL_NUMBER,
  paymentExports,
  paymentUndoneEmail,
  PERSON_FIELDS,
} from "./app";
import { createResolvers } from "./graphql";

// Public values.
export { expensesMigrations } from "./migrations";
export type { ExpensesHandle } from "./app";

const EXPENSES = "expenses";

/**
 * Who may do what with expenses: everyone their own, claims included; managers the claims of
 * their reports and the shared expenses in them; admins the categories and payroll numbers.
 */
export const expensesPermissions: ModulePermissions = {
  operations: [
    {
      key: MANAGE_SETTINGS,
      label: "Expenses settings",
      description:
        "Change expense categories, mileage rates, the foreign rate tolerance, the checks on a claim, and the account and codes exports use.",
    },
  ],
  grants: {
    EMPLOYEE: [
      {
        key: `${EXPENSE}.manage.unshared`,
        object: EXPENSE,
        actions: ["create", "read", "update", "delete"],
        scope: "self",
        onlyRecords: { shared: ["false"] },
      },
      {
        key: `${EXPENSE}.manage.own`,
        object: EXPENSE,
        actions: ["read", "update", "delete"],
        scope: "self",
      },
      {
        key: `${EXPENSE}.read.reports`,
        object: EXPENSE,
        actions: ["read"],
        scope: "all_reports",
      },
      { key: `${CLAIM}.read.own`, object: CLAIM, actions: ["read"], scope: "self" },
      { key: `${CLAIM}.read.reports`, object: CLAIM, actions: ["read"], scope: "all_reports" },
    ],
    ADMIN: [
      {
        key: `${PAYROLL_NUMBER}.manage`,
        object: "employee",
        actions: ["read", "update"],
        scope: "all",
        sensitiveFields: [PAYROLL_NUMBER],
      },
    ],
  },
  profiles: [FINANCE_PROFILE],
};

const historyCauses = {
  [`${EXPENSES}.claimed`]: "Claimed",
  [`${EXPENSES}.withdrawn`]: "Claim withdrawn",
  [`${EXPENSES}.marked_paid`]: "Marked paid",
  [`${EXPENSES}.payment_undone`]: "Payment undone",
  [`${EXPENSES}.sent_back`]: "Sent back",
};

/** A claim's expenses are decided, and a receipt reading applied, before that transaction commits. */
function finishBeforeCommit(deps: ExpensesDependencies): BeforeCommitHandler {
  return async (tx, events) => {
    await finishClaimApprovals(deps)(tx, events);
    await moveClaimsToNewManager(deps)(tx, events);
    await applyReceiptReads(deps)(tx, events);
  };
}

/**
 * Expenses: people record what they paid for, split into lines with VAT, and claim it back once
 * their manager approves.
 */
export const expensesModule = defineModule({
  id: EXPENSES,
  version: "0.1.0",
  sdkRange: packageJson.peerDependencies["@getbroccoli/sdk"],
  dependsOn: ["employees", "records", "approvals", "tasks"],
  create: ({ readSdl, perRequest, ...deps }) => {
    const { orm, records } = deps;
    const sameReceipts = createSameReceiptService(deps);
    const checks = createExpenseCheckService({ ...deps, sameReceipts });
    const categories = createCategoryService(deps);
    const expenses = createExpenseService(deps);
    const claims = createClaimService({ ...deps, checks });
    return {
      name: EXPENSES,
      typeDefs: readSdl(import.meta.url, "./graphql/schema.graphql"),
      resolvers: createResolvers({
        categories,
        settings: createSettingsService(deps),
        exportSettings: createExportSettingsService(deps),
        expenses,
        claims,
        checks,
        lines: createClaimLineExport(deps),
        payouts: createPayoutService(deps),
        sameReceipts,
        totals: createOwnTotalsService(deps),
        tasks: deps.tasks,
        perRequest,
      }),
      emailTemplates: {
        "expenses.claim_paid": claimPaidEmail(orm),
        "expenses.payment_undone": paymentUndoneEmail(orm, records),
        "expenses.expense_sent_back": expenseSentBackEmail(orm),
      },
      recordTypes: {
        ...expensesRecordTypes(orm),
        [EXPENSE_RECORD_TYPE]: {
          ...expenseRecordType(orm),
          approvalNotes: (ctx: SecurityContext, ids: readonly string[]) =>
            checks.approvalNotes(ctx, ids),
          approvalDetails: expenseApprovalDetails(orm),
        },
      },
      eventsBeforeCommit: finishBeforeCommit(deps),
      fields: PERSON_FIELDS,
      recordExports: { ...accountingExports(deps), ...paymentExports(deps) },
      exports: createExpensesHandle(deps) satisfies ExpensesHandle,
      permissions: expensesPermissions,
      historyCauses,
      parts: {
        demo: expensesDemo(deps),
        agentTools: expenseAgentTools({ expenses, claims, records, categories }),
      },
    };
  },
});
