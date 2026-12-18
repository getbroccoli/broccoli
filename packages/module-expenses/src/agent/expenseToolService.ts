import { ApplicationError } from "@getbroccoli/sdk";
import { NO_EMPLOYEE } from "@getbroccoli/sdk/agents";
import type { Records } from "@getbroccoli/sdk/records";
import { requireAgentWriteScope, type SecurityContext } from "@getbroccoli/sdk/security";

import type { ClaimService, ExpenseInput, ExpenseService, ExpenseView, MileageInput } from "../app";
import { EXPENSE_RECORD_TYPE } from "../app";
import {
  type AgentClaimDetail,
  type AgentClaimExpense,
  type AgentClaimList,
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

/** What the person's agent may do with expenses: their own, under the same rules as the screens. */
export interface ExpenseAgentToolService {
  /** The person's own expenses, newest spend first. */
  listMyExpenses(ctx: SecurityContext, origin: string): Promise<AgentExpenseList>;
  /** The person's own claims, newest first. */
  listMyClaims(ctx: SecurityContext, origin: string): Promise<AgentClaimList>;
  /** One claim the person may read, with its expenses and receipts. */
  readClaim(ctx: SecurityContext, claimId: string, origin: string): Promise<AgentClaimDetail>;
  /** Records a receipt expense for the person. */
  addExpense(
    ctx: SecurityContext,
    input: ExpenseInput,
    origin: string,
  ): Promise<AgentExpenseDetail>;
  /** Records a mileage journey for the person. */
  addMileage(
    ctx: SecurityContext,
    input: MileageInput,
    origin: string,
  ): Promise<AgentExpenseDetail>;
  /** A one-time link the person's agent uploads one receipt with. */
  addReceipt(
    ctx: SecurityContext,
    input: { expenseId: string; fileName: string },
    origin: string,
  ): Promise<{ uploadUrl: string; expiresAt: string; command: string }>;
  /** Submits the person's expenses as one claim. */
  claimExpenses(
    ctx: SecurityContext,
    input: { expenseIds: readonly string[]; title: string | null },
    origin: string,
  ): Promise<AgentClaimList["claims"][number]>;
}

/** The agent's expense tools, calling the same services as the screens. */
export function createExpenseAgentToolService({
  expenses,
  claims,
  records,
}: {
  expenses: ExpenseService;
  claims: ClaimService;
  records: Records;
}): ExpenseAgentToolService {
  return {
    async listMyExpenses(ctx, origin) {
      if (!ctx.user?.employeeId) return { expenses: [], hasMore: false, reason: NO_EMPLOYEE };
      const page = await expenses.listOwnExpenses(ctx, { first: AGENT_PAGE });
      return {
        expenses: page.edges.map(({ node }) => expenseSummary(node, origin)),
        hasMore: page.pageInfo.hasNextPage,
        reason: null,
      };
    },
    async listMyClaims(ctx, origin) {
      if (!ctx.user?.employeeId) return { claims: [], hasMore: false, reason: NO_EMPLOYEE };
      const page = await claims.listOwnClaims(ctx, { first: AGENT_PAGE });
      return {
        claims: page.edges.map(({ node }) => claimSummary(node, origin)),
        hasMore: page.pageInfo.hasNextPage,
        reason: null,
      };
    },
    async readClaim(ctx, claimId, origin) {
      const claim = (await claims.readClaims(ctx, [claimId])).get(claimId);
      if (!claim) throw new ApplicationError("NOT_FOUND", "There is no such claim.");
      const rows = (await expenses.readClaimExpenses(ctx, [claimId])).get(claimId) ?? [];
      return claimDetail(claim, await receiptExpenses(records, ctx, origin, rows), origin);
    },
    async addExpense(ctx, input, origin) {
      requireAgentWriteScope(ctx);
      return expenseDetail(await expenses.createExpense(ctx, input), origin);
    },
    async addMileage(ctx, input, origin) {
      requireAgentWriteScope(ctx);
      return expenseDetail(await expenses.createMileage(ctx, input), origin);
    },
    async addReceipt(ctx, { expenseId, fileName }, origin) {
      requireAgentWriteScope(ctx);
      return records.attachmentUploadLink(ctx, {
        recordType: EXPENSE_RECORD_TYPE,
        recordId: expenseId,
        fileName,
        origin,
      });
    },
    async claimExpenses(ctx, input, origin) {
      requireAgentWriteScope(ctx);
      return claimSummary(await claims.claimExpenses(ctx, input), origin);
    },
  };
}

/** The claim's expenses with the receipt links the person may read. */
async function receiptExpenses(
  records: Records,
  ctx: SecurityContext,
  origin: string,
  rows: readonly ExpenseView[],
): Promise<AgentClaimExpense[]> {
  const files = await records.listAttachments(
    ctx,
    EXPENSE_RECORD_TYPE,
    rows.map(({ id }) => id),
  );
  return rows.map((expense) => ({
    ...expenseDetail(expense, origin),
    receipts: (files.get(expense.id) ?? []).map((file): AgentReceipt => ({
      attachmentId: file.id,
      name: file.name,
      url: appLink(origin, file.url),
    })),
  }));
}
