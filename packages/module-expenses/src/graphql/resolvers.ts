import DataLoader from "dataloader";
import { mutationPayload, type PerRequest, toEnum } from "@getbroccoli/sdk/graphql";

import type {
  CategoryService,
  ClaimService,
  ClaimView,
  ExpenseCategory,
  ExpenseInput,
  ExpenseService,
  ExpenseView,
} from "../app";
import type { VatRate } from "../domain";
import type { ExpenseLineInput, Resolvers, ResolversTypes } from "./resolvers.gen";

/** The services the module's resolvers call. */
export interface ExpensesResolverServices {
  categories: CategoryService;
  expenses: ExpenseService;
  claims: ClaimService;
  /** The API's per-request slot, for the resolvers' DataLoaders. */
  perRequest: PerRequest;
}

export function createResolvers({
  categories,
  expenses,
  claims,
  perRequest,
}: ExpensesResolverServices): Resolvers {
  const loaders = expensesLoaders({ categories, expenses, claims, perRequest });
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
    },
    Expense: {
      status: ({ status }) => toEnum(status),
      // shortcut: one history query per expense; batch it when a list selects history.
      history: ({ id }, { first, after }, context) =>
        expenses.readHistory(context.getActor(), id, { first: first ?? undefined, after }),
      claim: ({ claimId }, _args, context) =>
        claimId ? loaders(context).claims.load(claimId) : null,
      rejectedFromClaim: ({ rejectedFromClaimId }, _args, context) =>
        rejectedFromClaimId ? loaders(context).claims.load(rejectedFromClaimId) : null,
    },
    ExpenseLine: {
      category: async ({ categoryId }, _args, context) =>
        (await loaders(context).categories.load(categoryId))!,
      vatRate: ({ vatRate }) => toEnum(vatRate),
    },
    ExpenseClaim: {
      status: ({ status }) => toEnum(status),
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
function expensesLoaders({ categories, expenses, claims, perRequest }: ExpensesResolverServices) {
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

function expenseInput(input: {
  spendDate: string;
  merchant: string;
  description?: string | null;
  lines: readonly ExpenseLineInput[];
}): ExpenseInput {
  return {
    spendDate: input.spendDate,
    merchant: input.merchant,
    description: input.description ?? null,
    lines: input.lines.map((line) => ({
      categoryId: line.categoryId,
      description: line.description ?? null,
      amount: line.amount,
      vatRate: line.vatRate.toLowerCase() as VatRate,
    })),
  };
}
