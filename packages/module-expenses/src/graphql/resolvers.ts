import DataLoader from "dataloader";
import { todayInLondon, parseCalendarDate } from "@getbroccoli/sdk/dates";
import { mutationPayload, type PerRequest, toEnum } from "@getbroccoli/sdk/graphql";

import type {
  CategoryService,
  ClaimService,
  ClaimView,
  ExpenseCategory,
  ExpenseInput,
  ExpenseService,
  ExpenseView,
  MileageInput,
  MileageRateInput,
  PayoutService,
} from "../app";
import { canUndoFromList, type VatRate } from "../domain";
import type {
  ExpenseLineInput,
  MileageInput as MileageGraphInput,
  MileageQuoteInput,
  MileageRateInput as MileageRateGraphInput,
  MileageUpdateInput,
  Resolvers,
  ResolversTypes,
} from "./resolvers.gen";

/** The services the module's resolvers call. */
export interface ExpensesResolverServices {
  categories: CategoryService;
  expenses: ExpenseService;
  claims: ClaimService;
  payouts: PayoutService;
  /** The API's per-request slot, for the resolvers' DataLoaders. */
  perRequest: PerRequest;
}

export function createResolvers({
  categories,
  expenses,
  claims,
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
      expenseClaims: (_parent, { statuses, first, after }, context) =>
        claims.listClaims(context.getActor(), {
          first: first ?? undefined,
          after,
          statuses: lower(statuses),
        }),
      expenses: (_parent, { statuses, first, after }, context) =>
        expenses.listExpenses(context.getActor(), {
          first: first ?? undefined,
          after,
          statuses: lower(statuses),
        }),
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

function journeyInput(
  input: MileageGraphInput | MileageQuoteInput | Omit<MileageUpdateInput, "id">,
): MileageInput {
  return {
    spendDate: input.spendDate,
    origin: input.origin,
    destination: input.destination,
    returnJourney: input.returnJourney,
    miles: input.miles,
    vehicle: input.vehicle.toLowerCase(),
    passengers: input.passengers,
    purpose: input.purpose ?? null,
  };
}

function quoteInput(input: MileageQuoteInput) {
  return { ...journeyInput(input), expenseId: input.expenseId ?? null };
}

function rateInput(input: MileageRateGraphInput): MileageRateInput {
  return {
    vehicle: input.vehicle.toLowerCase(),
    companyFirstPence: input.companyFirstPence,
    companyAbovePence: input.companyAbovePence,
  };
}

function lower<Status extends string>(
  statuses: readonly Status[] | null | undefined,
): Lowercase<Status>[] | null {
  return statuses?.map((status) => status.toLowerCase() as Lowercase<Status>) ?? null;
}

/** Undo paid shows on the list for a claim paid within the last 30 days. */
function undoFromList(status: string, paidOn: string | null): boolean {
  const day = status === "paid" && paidOn ? parseCalendarDate(paidOn) : undefined;
  return day ? canUndoFromList(day, todayInLondon()) : false;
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
