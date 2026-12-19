import { todayInLondon } from "@getbroccoli/sdk/dates";
import { mutationPayload, type PerRequest, toEnum } from "@getbroccoli/sdk/graphql";

import type {
  CategoryService,
  ClaimLineExportService,
  ClaimService,
  ExpenseCheckService,
  ExpenseService,
  ExpenseSettingsModel,
  PayoutService,
  SettingsService,
} from "../app";
import { selectionOf } from "./claimArgs";
import { expenseLoaders } from "./expenseLoaders";
import type { Resolvers, ResolversTypes } from "./resolvers.gen";
import {
  categoryLimit,
  categoryLimitField,
  expenseInput,
  journeyInput,
  lower,
  quoteInput,
  rateInput,
  undoFromList,
} from "./resolverInput";

/** The services the module's resolvers call. */
export interface ExpensesResolverServices {
  categories: CategoryService;
  settings: SettingsService;
  expenses: ExpenseService;
  claims: ClaimService;
  checks: ExpenseCheckService;
  lines: ClaimLineExportService;
  payouts: PayoutService;
  /** The API's per-request slot, for the resolvers' DataLoaders. */
  perRequest: PerRequest;
}

export function createResolvers({
  categories,
  settings,
  expenses,
  claims,
  checks,
  lines,
  payouts,
  perRequest,
}: ExpensesResolverServices): Resolvers {
  const loaders = expenseLoaders({ categories, expenses, claims, checks, perRequest });
  const readSettings = async (context: {
    getActor: () => Parameters<SettingsService["read"]>[0];
  }): Promise<ExpenseSettingsModel> => {
    const actor = context.getActor();
    const [claimSettings, foreign, ratesAvailable] = await Promise.all([
      settings.read(actor),
      expenses.readExpenseSettings(actor),
      expenses.ratesAvailable(actor),
    ]);
    return { ...claimSettings, ...foreign, ratesAvailable };
  };
  return {
    Query: {
      expenseCurrency: (_parent, _args, context) => expenses.readCurrency(context.getActor()),
      expenseSettings: (_parent, _args, context) => readSettings(context),
      expenseReceiptReading: (_parent, _args, context) =>
        expenses.receiptReadingAvailable(context.getActor()),
      expenseCategories: (_parent, _args, context) => categories.listCategories(context.getActor()),
      myExpenses: (_parent, { statuses, first, after }, context) =>
        expenses.listOwnExpenses(context.getActor(), {
          first: first ?? undefined,
          after,
          statuses: statuses?.map((status) => status.toLowerCase() as Lowercase<typeof status>),
        }),
      myExpenseClaims: (_parent, { first, after }, context) =>
        claims.listOwnClaims(context.getActor(), { first: first ?? undefined, after }),
      expense: (_parent, { id }, context) => loaders(context).expenses.load(id),
      expenseClaim: (_parent, { id }, context) => loaders(context).claims.load(id),
      mileageQuote: (_parent, { input }, context) =>
        expenses.mileageQuote(context.getActor(), quoteInput(input)),
      mileageRates: (_parent, _args, context) => expenses.listMileageRates(context.getActor()),
      expenseClaims: (_parent, args, context) =>
        claims.listClaims(context.getActor(), {
          first: args.first ?? undefined,
          after: args.after,
          ...selectionOf(args),
        }),
      expenseClaimLinesExport: (_parent, args, context) =>
        lines.exportLines(context.getActor(), selectionOf(args)),
      expenses: (_parent, { statuses, first, after }, context) =>
        expenses.listExpenses(context.getActor(), {
          first: first ?? undefined,
          after,
          statuses: lower(statuses),
        }),
      expenseExchangeRate: (_parent, { currency, on }, context) =>
        expenses.readExchangeRate(context.getActor(), { currency, on }),
    },
    Mutation: { expenses: () => ({}) },
    ExpensesMutations: {
      prepareReceipt: (_parent, _args, context) =>
        mutationPayload<ResolversTypes["ExpenseSavePayload"]>(
          async () => ({ expense: await expenses.prepareReceipt(context.getActor()) }),
          ["INVALID_INPUT", "NOT_FOUND", "CONFLICT"],
        ),
      syncReceipt: (_parent, { input }, context) =>
        mutationPayload<ResolversTypes["ExpenseSavePayload"]>(
          async () => ({
            expense: await expenses.syncReceipt(context.getActor(), input),
          }),
          ["INVALID_INPUT", "NOT_FOUND", "CONFLICT"],
        ),
      create: (_parent, { input }, context) =>
        mutationPayload<ResolversTypes["ExpenseSavePayload"]>(
          async () => ({
            expense: await expenses.createExpense(context.getActor(), expenseInput(input)),
          }),
          ["INVALID_INPUT", "NOT_FOUND", "CONFLICT"],
        ),
      update: (_parent, { input: { id, ...input } }, context) =>
        mutationPayload<ResolversTypes["ExpenseSavePayload"]>(
          async () => ({
            expense: await expenses.changeExpense(context.getActor(), {
              ...expenseInput(input),
              expenseId: id,
            }),
          }),
          ["INVALID_INPUT", "NOT_FOUND", "CONFLICT"],
        ),
      delete: (_parent, { input: { id } }, context) =>
        mutationPayload<ResolversTypes["ExpenseDeletePayload"]>(async () => {
          await expenses.deleteExpense(context.getActor(), id);
          return { deletedId: id };
        }, ["NOT_FOUND", "CONFLICT"]),
      claim: (_parent, { input }, context) =>
        mutationPayload<ResolversTypes["ExpenseClaimPayload"]>(
          async () => ({
            claim: await claims.claimExpenses(context.getActor(), {
              expenseIds: input.expenseIds,
              title: input.title ?? null,
            }),
          }),
          ["INVALID_INPUT", "NOT_FOUND", "CONFLICT"],
        ),
      withdrawClaim: (_parent, { input }, context) =>
        mutationPayload<ResolversTypes["ExpenseClaimPayload"]>(
          async () => ({ claim: await claims.withdrawClaim(context.getActor(), input.claimId) }),
          ["INVALID_INPUT", "NOT_FOUND", "CONFLICT"],
        ),
      markClaimsPaid: (_parent, { input }, context) =>
        mutationPayload<ResolversTypes["ExpenseClaimsPaidPayload"]>(
          async () => ({
            claims: await payouts.markPaid(
              context.getActor(),
              {
                claimIds: input.claimIds,
                paidOn: input.paidOn,
                method: input.method.toLowerCase(),
                reference: input.reference ?? null,
              },
              todayInLondon(),
            ),
          }),
          ["INVALID_INPUT", "NOT_FOUND", "CONFLICT"],
        ),
      undoClaimPaid: (_parent, { input }, context) =>
        mutationPayload<ResolversTypes["ExpenseClaimPayload"]>(
          async () => ({
            claim: await payouts.undoPaid(context.getActor(), input),
          }),
          ["INVALID_INPUT", "NOT_FOUND", "CONFLICT"],
        ),
      sendExpensesBack: (_parent, { input }, context) =>
        mutationPayload<ResolversTypes["SendExpensesBackPayload"]>(
          async () => ({
            expenses: await payouts.sendBack(context.getActor(), input),
          }),
          ["INVALID_INPUT", "NOT_FOUND", "CONFLICT"],
        ),
      updateSettings: (_parent, { input }, context) =>
        mutationPayload<ResolversTypes["ExpenseSettingsPayload"]>(async () => {
          await settings.update(context.getActor(), input);
          return { settings: await readSettings(context) };
        }, ["INVALID_INPUT"]),
      createCategory: (_parent, { input }, context) =>
        mutationPayload<ResolversTypes["ExpenseCategorySavePayload"]>(async () => {
          const actor = context.getActor();
          return {
            category: await categories.addCategory(actor, {
              name: input.name,
              ledgerCode: input.ledgerCode ?? null,
              ...(await categoryLimit(actor, expenses, input.limit ?? null)),
            }),
          };
        }, ["INVALID_INPUT", "NOT_FOUND", "CONFLICT"]),
      updateCategory: (_parent, { input }, context) =>
        mutationPayload<ResolversTypes["ExpenseCategorySavePayload"]>(async () => {
          const actor = context.getActor();
          const current =
            input.limit === undefined
              ? ((await categories.listCategories(actor)).find(
                  (category) => category.id === input.id,
                ) ?? null)
              : null;
          return {
            category: await categories.changeCategory(actor, {
              id: input.id,
              name: input.name,
              ledgerCode: input.ledgerCode ?? null,
              active: input.active,
              ...(input.limit === undefined && current
                ? {
                    limitAmountMinor: current.limitAmountMinor,
                    limitBasis: current.limitBasis,
                    limitAction: current.limitAction,
                  }
                : await categoryLimit(actor, expenses, input.limit ?? null)),
            }),
          };
        }, ["INVALID_INPUT", "NOT_FOUND", "CONFLICT"]),
      createMileage: (_parent, { input }, context) =>
        mutationPayload<ResolversTypes["ExpenseSavePayload"]>(
          async () => ({
            expense: await expenses.createMileage(context.getActor(), journeyInput(input)),
          }),
          ["INVALID_INPUT", "NOT_FOUND", "CONFLICT"],
        ),
      updateMileage: (_parent, { input: { id, ...input } }, context) =>
        mutationPayload<ResolversTypes["ExpenseSavePayload"]>(
          async () => ({
            expense: await expenses.updateMileage(context.getActor(), {
              ...journeyInput(input),
              expenseId: id,
            }),
          }),
          ["INVALID_INPUT", "NOT_FOUND", "CONFLICT"],
        ),
      updateExpenseSettings: (_parent, { input }, context) =>
        mutationPayload<ResolversTypes["ExpenseSettingsSavePayload"]>(async () => {
          await expenses.updateExpenseSettings(context.getActor(), input);
          return { settings: await readSettings(context) };
        }, ["INVALID_INPUT"]),
      updateMileageRates: (_parent, { input }, context) =>
        mutationPayload<ResolversTypes["MileageRatesSavePayload"]>(async () => {
          const actor = context.getActor();
          await expenses.updateMileageRates(actor, input.rates.map(rateInput));
          return { rates: await expenses.listMileageRates(actor) };
        }, ["INVALID_INPUT"]),
    },
    Expense: {
      kind: ({ kind }) => toEnum(kind),
      status: ({ status }) => toEnum(status),
      filledFromReceipt: ({ filledFromReceipt }) => filledFromReceipt.map((field) => toEnum(field)),
      foreign: ({ foreign }) =>
        foreign && {
          ...foreign,
          source: toEnum(foreign.source),
          flag: foreign.flag ? toEnum(foreign.flag) : null,
        },
      warnings: ({ id }, _args, context) => loaders(context).warnings.load(id),
      // shortcut: one history query per expense; batch it when a list selects history.
      history: ({ id }, { first, after }, context) =>
        expenses.readHistory(context.getActor(), id, { first: first ?? undefined, after }),
      claim: ({ claimId }, _args, context) =>
        claimId ? loaders(context).claims.load(claimId) : null,
      rejectedFromClaim: ({ rejectedFromClaimId }, _args, context) =>
        rejectedFromClaimId ? loaders(context).claims.load(rejectedFromClaimId) : null,
    },
    ExpenseCategory: {
      limit: (category, _args, context) =>
        categoryLimitField(category, () => loaders(context).currency()),
    },
    ExpenseLine: {
      category: ({ categoryId }, _args, context) =>
        categoryId ? loaders(context).categories.load(categoryId) : null,
      vatRate: ({ vatRate }) => toEnum(vatRate),
    },
    MileageJourney: {
      vehicle: ({ vehicle }) => toEnum(vehicle),
    },
    MileageQuoteLine: {
      band: ({ band }) => toEnum(band),
    },
    MileageRate: {
      vehicle: ({ vehicle }) => toEnum(vehicle),
    },
    ExpenseClaim: {
      status: ({ status }) => toEnum(status),
      paymentMethod: ({ paymentMethod }) => (paymentMethod ? toEnum(paymentMethod) : null),
      canUndoFromList: ({ status, paidOn }) => undoFromList(status, paidOn),
      // shortcut: one history query per claim; batch it when a list selects history.
      history: ({ id }, { first, after }, context) =>
        claims.readHistory(context.getActor(), id, { first: first ?? undefined, after }),
      expenses: ({ id }, _args, context) => loaders(context).claimExpenses.load(id),
    },
    ExpenseMoney: {
      minor: ({ minor }) => minor.toString(),
    },
  };
}
