import type { BeforeCommitHandler } from "@getbroccoli/sdk/db";
import { defineModule } from "@getbroccoli/sdk/module";
import type { ModulePermissions, SecurityContext } from "@getbroccoli/sdk/security";

import packageJson from "../package.json" with { type: "json" };

import { expenseAgentTools } from "./agent";
import {
  CLAIM,
  claimPaidEmail,
  createCategoryService,
  createClaimLineExport,
  createClaimService,
  createExpenseCheckService,
  createExpenseService,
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
  FINANCE_PROFILE,
  applyReceiptReads,
  createSameReceiptService,
  finishClaimApprovals,
  moveClaimsToNewManager,
  MANAGE_SETTINGS,
  paymentUndoneEmail,
} from "./app";
import { createResolvers } from "./graphql";

// Public values.
export { expensesMigrations } from "./migrations";

const EXPENSES = "expenses";

/**
 * Who may do what with expenses: everyone their own, claims included; managers the claims of
 * their reports and the shared expenses in them; admins the categories.
 */
export const expensesPermissions: ModulePermissions = {
  operations: [
    {
      key: MANAGE_SETTINGS,
      label: "Expenses settings",
      description:
        "Change expense categories, mileage rates, the foreign rate tolerance and the checks on a claim.",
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

/**
 * Expenses: people record what they paid for, split into lines with VAT, and claim it back once
 * their manager approves.
 */
export const expensesModule = defineModule({
  id: EXPENSES,
  version: "0.1.0",
  sdkRange: packageJson.peerDependencies["@getbroccoli/sdk"],
  dependsOn: ["employees", "records", "approvals", "tasks"],
  create: ({ readSdl, perRequest, orm, employees, records, ...dependencies }) => {
    const sameReceipts = createSameReceiptService({ orm, employees, records });
    const checks = createExpenseCheckService({ orm, records, ...dependencies, sameReceipts });
    const categories = createCategoryService({ orm, logger: dependencies.logger });
    const settings = createSettingsService({ orm, ...dependencies });
    const expenses = createExpenseService({ orm, employees, records, ...dependencies });
    const claims = createClaimService({ orm, employees, records, ...dependencies, checks });
    const payouts = createPayoutService({ orm, employees, records, ...dependencies });
    return {
      name: EXPENSES,
      typeDefs: readSdl(import.meta.url, "./graphql/schema.graphql"),
      resolvers: createResolvers({
        categories,
        settings,
        expenses,
        claims,
        checks,
        lines: createClaimLineExport({ orm, employees, logger: dependencies.logger }),
        payouts,
        sameReceipts,
        totals: createOwnTotalsService({ orm, ...dependencies }),
        tasks: dependencies.tasks,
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
      // A claim's expenses are decided, and a receipt reading is applied, before that transaction commits.
      eventsBeforeCommit: (async (tx, events) => {
        await finishClaimApprovals({ records, ...dependencies })(tx, events);
        await moveClaimsToNewManager({ employees, ...dependencies })(tx, events);
        await applyReceiptReads(dependencies)(tx, events);
      }) satisfies BeforeCommitHandler,
      permissions: expensesPermissions,
      historyCauses,
      parts: {
        demo: expensesDemo({
          records,
          companyCurrency: dependencies.companyCurrency,
          logger: dependencies.logger,
          exchangeRates: dependencies.exchangeRates,
        }),
        agentTools: expenseAgentTools({ expenses, claims, records, categories }),
      },
    };
  },
});
