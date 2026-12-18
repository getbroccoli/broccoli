import { ApplicationError } from "@getbroccoli/sdk";
import { NO_EMPLOYEE } from "@getbroccoli/sdk/agents";
import type { RecordAttachmentUploadLink, Records } from "@getbroccoli/sdk/records";
import type { SecurityContext } from "@getbroccoli/sdk/security";

import {
  type CategoryService,
  type ClaimService,
  EXPENSE_RECORD_TYPE,
  type ExpenseInput,
  type ExpenseService,
  type ExpenseView,
  type MileageInput,
} from "../app";
import type { ExpenseStatus } from "../db";
import {
  type AgentCategoryList,
  type AgentClaimDetail,
  type AgentClaimExpense,
  type AgentClaimList,
  type AgentClaimSummary,
  type AgentExpenseDetail,
  type AgentExpenseList,
  type AgentReceipt,
  claimDetail,
  claimSummary,
  expenseDetail,
  expenseSummary,
  appLink,
} from "./expenseAnswers";
import { AGENT_PAGE } from "./expenseToolDefinitions";

/** One page of the person's expenses. Omit `statuses` to list every status. */
export interface AgentExpensePage {
  first?: number;
  after?: string | null;
  statuses?: readonly ExpenseStatus[] | null;
}

/** One page of the person's claims. */
export interface AgentClaimPage {
  first?: number;
  after?: string | null;
}

/** What the person's agent may do with expenses: their own, under the same rules as the screens. */
export interface ExpenseAgentToolService {
  /** The company's categories, retired ones too, so a line can name the id it needs. */
  listCategories: (ctx: SecurityContext) => Promise<AgentCategoryList>;
  /** The person's own expenses, newest spend first. */
  listMyExpenses: (
    ctx: SecurityContext,
    origin: string,
    page?: AgentExpensePage,
  ) => Promise<AgentExpenseList>;
  /** The person's own claims, newest first. */
  listMyClaims: (
    ctx: SecurityContext,
    origin: string,
    page?: AgentClaimPage,
  ) => Promise<AgentClaimList>;
  /** One claim the person may read, with its expenses and receipts. */
  readClaim: (ctx: SecurityContext, claimId: string, origin: string) => Promise<AgentClaimDetail>;
  /** Records a receipt expense for the person. */
  addExpense: (
    ctx: SecurityContext,
    input: ExpenseInput,
    origin: string,
  ) => Promise<AgentExpenseDetail>;
  /** Records a mileage journey for the person. */
  addMileage: (
    ctx: SecurityContext,
    input: MileageInput,
    origin: string,
  ) => Promise<AgentExpenseDetail>;
  /** A one-time link the person's agent uploads one receipt with. */
  attachReceipt: (
    ctx: SecurityContext,
    input: { expenseId: string; fileName: string },
    origin: string,
  ) => Promise<RecordAttachmentUploadLink>;
  /** Submits the person's expenses as one claim. */
  claimExpenses: (
    ctx: SecurityContext,
    input: { expenseIds: readonly string[]; title: string | null },
    origin: string,
  ) => Promise<AgentClaimSummary>;
}

/** The agent's expense tools, calling the same services as the screens. */
export function createExpenseAgentToolService({
  expenses,
  claims,
  records,
  categories,
}: {
  expenses: ExpenseService;
  claims: ClaimService;
  records: Records;
  categories: CategoryService;
}): ExpenseAgentToolService {
  return {
    listCategories: async (ctx) => ({
      categories: (await categories.listCategories(ctx)).map(({ id, name, active }) => ({
        id,
        name,
        active,
      })),
    }),
    listMyExpenses: async (ctx, origin, page) => {
      if (!ctx.user?.employeeId) {
        return { expenses: [], hasMore: false, endCursor: null, reason: NO_EMPLOYEE };
      }
      const listed = await expenses.listOwnExpenses(ctx, {
        first: pageSize(page?.first),
        after: page?.after ?? null,
        statuses: page?.statuses ?? null,
      });
      return {
        expenses: listed.edges.map(({ node }) => expenseSummary(node, origin)),
        hasMore: listed.pageInfo.hasNextPage,
        endCursor: listed.pageInfo.endCursor,
        reason: null,
      };
    },
    listMyClaims: async (ctx, origin, page) => {
      if (!ctx.user?.employeeId) {
        return { claims: [], hasMore: false, endCursor: null, reason: NO_EMPLOYEE };
      }
      const listed = await claims.listOwnClaims(ctx, {
        first: pageSize(page?.first),
        after: page?.after ?? null,
      });
      return {
        claims: listed.edges.map(({ node }) => claimSummary(node, origin)),
        hasMore: listed.pageInfo.hasNextPage,
        endCursor: listed.pageInfo.endCursor,
        reason: null,
      };
    },
    readClaim: async (ctx, claimId, origin) => {
      const claim = (await claims.readClaims(ctx, [claimId])).get(claimId);
      if (!claim) throw new ApplicationError("NOT_FOUND", "There is no such claim.");
      const rows = (await expenses.readClaimExpenses(ctx, [claimId])).get(claimId) ?? [];
      return claimDetail(
        claim,
        await receiptExpenses(records, categories, ctx, origin, rows),
        origin,
      );
    },
    addExpense: async (ctx, input, origin) =>
      expenseDetail(
        await expenses.createExpense(ctx, input),
        origin,
        await namesById(categories, ctx),
      ),
    addMileage: async (ctx, input, origin) =>
      expenseDetail(
        await expenses.createMileage(ctx, input),
        origin,
        await namesById(categories, ctx),
      ),
    attachReceipt: (ctx, { expenseId, fileName }, origin) =>
      records.attachmentUploadLink(ctx, {
        recordType: EXPENSE_RECORD_TYPE,
        recordId: expenseId,
        fileName,
        origin,
      }),
    claimExpenses: async (ctx, input, origin) =>
      claimSummary(await claims.claimExpenses(ctx, input), origin),
  };
}

/** The claim's expenses with the receipt links the person opens in Broccoli. */
async function receiptExpenses(
  records: Records,
  categories: CategoryService,
  ctx: SecurityContext,
  origin: string,
  rows: readonly ExpenseView[],
): Promise<AgentClaimExpense[]> {
  const [files, names] = await Promise.all([
    records.listAttachments(
      ctx,
      EXPENSE_RECORD_TYPE,
      rows.map(({ id }) => id),
    ),
    namesById(categories, ctx),
  ]);
  return rows.map((expense) => ({
    ...expenseDetail(expense, origin, names),
    receipts: (files.get(expense.id) ?? []).map((file): AgentReceipt => ({
      attachmentId: file.id,
      name: file.name,
      url: appLink(origin, file.url),
    })),
  }));
}

async function namesById(categories: CategoryService, ctx: SecurityContext) {
  const listed = await categories.listCategories(ctx);
  return new Map(listed.map(({ id, name }) => [id, name]));
}

/** At most one agent page. A missing or too-small size still returns one row. */
function pageSize(first: number | undefined): number {
  if (first === undefined) return AGENT_PAGE;
  if (!Number.isInteger(first) || first < 1) return 1;
  return Math.min(first, AGENT_PAGE);
}
