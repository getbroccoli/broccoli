import DataLoader from "dataloader";
import { todayInLondon } from "@getbroccoli/sdk/dates";
import { mutationPayload, type PerRequest, toEnum } from "@getbroccoli/sdk/graphql";

import type {
  CategoryService,
  ClaimLineExportService,
  ClaimService,
  ClaimView,
  ExpenseCategory,
  ExpenseService,
  ExpenseView,
  PayoutService,
} from "../app";
import { selectionOf } from "./claimArgs";
import type { Resolvers, ResolversTypes } from "./resolvers.gen";
import {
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
  expenses: ExpenseService;
  claims: ClaimService;
  lines: ClaimLineExportService;
  payouts: PayoutService;
  /** The API's per-request slot, for the resolvers' DataLoaders. */
  perRequest: PerRequest;
}

export function createResolvers({
  categories,
  expenses,
  claims,
  lines,
  payouts,
  perRequest,
}: ExpensesResolverServices): Resolvers {
  const loaders = expensesLoaders({ categories, expenses, claims, payouts, perRequest });
  return {
    Query: {
      expenseCurrency: (_parent, _args, context) => expenses.readCurrency(context.getActor()),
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
      expenseSettings: async (_parent, _args, context) => {
        const actor = context.getActor();
        const [settings, ratesAvailable] = await Promise.all([
          expenses.readExpenseSettings(actor),
          expenses.ratesAvailable(actor),
        ]);
        return { ...settings, ratesAvailable };
      },
      expenseExchangeRate: (_parent, { currency, on }, context) =>
        expenses.readExchangeRate(context.getActor(), { currency, on }),
    },
    Mutation: { expenses: () => ({}) },
    ExpensesMutations: {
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
      createCategory: (_parent, { input }, context) =>
        mutationPayload<ResolversTypes["ExpenseCategorySavePayload"]>(
          async () => ({
            category: await categories.addCategory(context.getActor(), {
              name: input.name,
              ledgerCode: input.ledgerCode ?? null,
            }),
          }),
          ["INVALID_INPUT", "NOT_FOUND", "CONFLICT"],
        ),
      updateCategory: (_parent, { input }, context) =>
        mutationPayload<ResolversTypes["ExpenseCategorySavePayload"]>(
          async () => ({
            category: await categories.changeCategory(context.getActor(), {
              ...input,
              ledgerCode: input.ledgerCode ?? null,
            }),
          }),
          ["INVALID_INPUT", "NOT_FOUND", "CONFLICT"],
        ),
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
          const actor = context.getActor();
          await expenses.updateExpenseSettings(actor, input);
          const [settings, ratesAvailable] = await Promise.all([
            expenses.readExpenseSettings(actor),
            expenses.ratesAvailable(actor),
          ]);
          return { settings: { ...settings, ratesAvailable } };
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
      foreign: ({ foreign }) =>
        foreign && {
          ...foreign,
          source: toEnum(foreign.source),
          flag: foreign.flag ? toEnum(foreign.flag) : null,
        },
      // shortcut: one history query per expense; batch it when a list selects history.
      history: ({ id }, { first, after }, context) =>
        expenses.readHistory(context.getActor(), id, { first: first ?? undefined, after }),
      claim: ({ claimId }, _args, context) =>
        claimId ? loaders(context).claims.load(claimId) : null,
      rejectedFromClaim: ({ rejectedFromClaimId }, _args, context) =>
        rejectedFromClaimId ? loaders(context).claims.load(rejectedFromClaimId) : null,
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

/** Per-request DataLoaders, so a list reads its categories, expenses and claims in one query each. */
function expensesLoaders({
  categories,
  expenses,
  claims,
  perRequest,
}: Omit<ExpensesResolverServices, "lines">) {
  return perRequest((context) => {
    const ctx = context.getActor();
    return {
      categories: new DataLoader<string, ExpenseCategory | null>(async (ids) => {
        const byId = new Map((await categories.listCategories(ctx)).map((c) => [c.id, c]));
        return ids.map((id) => byId.get(id) ?? null);
      }),
      expenses: new DataLoader<string, ExpenseView | null>(async (ids) => {
        const read = await expenses.readExpenses(ctx, ids);
        return ids.map((id) => read.get(id) ?? null);
      }),
      claims: new DataLoader<string, ClaimView | null>(async (ids) => {
        const read = await claims.readClaims(ctx, ids);
        return ids.map((id) => read.get(id) ?? null);
      }),
      claimExpenses: new DataLoader<string, ExpenseView[]>(async (ids) => {
        const read = await expenses.readClaimExpenses(ctx, ids);
        return ids.map((id) => read.get(id) ?? []);
      }),
    };
  });
}
