import { agentTool, agentToolPart, type AgentToolPart } from "@getbroccoli/sdk/agents";
import type { Records } from "@getbroccoli/sdk/records";

import type { CategoryService, ClaimService, ExpenseService } from "../app";
import {
  ADD_EXPENSE,
  ADD_MILEAGE,
  ATTACH_FILE,
  CLAIM_EXPENSES,
  LIST_CATEGORIES,
  LIST_MY_CLAIMS,
  LIST_MY_EXPENSES,
  READ_CLAIM,
} from "./expenseToolDefinitions";
import { createExpenseAgentToolService, type ExpenseAgentToolService } from "./expenseToolService";

/**
 * The person's expense tools. Deciding a claim uses core's task tools. Paying a claim and changing
 * Expenses settings are not tools.
 */
export function expenseAgentTools(dependencies: {
  expenses: ExpenseService;
  claims: ClaimService;
  records: Records;
  categories: CategoryService;
}): AgentToolPart {
  const expenses = createExpenseAgentToolService(dependencies);
  return agentToolPart({
    instruction:
      "Act as the person. List categories with expenses_list_categories, expenses with expenses_list_my_expenses and claims with expenses_list_my_claims, read one claim with expenses_read_claim, add a receipt expense with expenses_add_expense or mileage with expenses_add_mileage, add a receipt image with expenses_attach_file, and submit with expenses_claim_expenses. Decisions use the task tools. Paying claims and Expenses settings are not available to you.",
    tools: [...readTools(expenses), ...writeTools(expenses)],
  });
}

function readTools(expenses: ExpenseAgentToolService) {
  return [
    agentTool({
      ...LIST_CATEGORIES,
      name: "expenses_list_categories",
      scope: "broccoli:read",
      answer: expenses.listCategories,
    }),
    agentTool({
      ...LIST_MY_EXPENSES,
      name: "expenses_list_my_expenses",
      scope: "broccoli:read",
      answer: (ctx, page, { origin }) => expenses.listMyExpenses(ctx, origin, page),
    }),
    agentTool({
      ...LIST_MY_CLAIMS,
      name: "expenses_list_my_claims",
      scope: "broccoli:read",
      answer: (ctx, page, { origin }) => expenses.listMyClaims(ctx, origin, page),
    }),
    agentTool({
      ...READ_CLAIM,
      name: "expenses_read_claim",
      scope: "broccoli:read",
      answer: (ctx, { claimId }, { origin }) => expenses.readClaim(ctx, claimId, origin),
    }),
  ];
}

function writeTools(expenses: ExpenseAgentToolService) {
  return [
    agentTool({
      ...ADD_EXPENSE,
      name: "expenses_add_expense",
      scope: "broccoli:write",
      answer: (ctx, input, { origin }) => expenses.addExpense(ctx, input, origin),
    }),
    agentTool({
      ...ADD_MILEAGE,
      name: "expenses_add_mileage",
      scope: "broccoli:write",
      answer: (ctx, input, { origin }) => expenses.addMileage(ctx, input, origin),
    }),
    agentTool({
      ...ATTACH_FILE,
      name: "expenses_attach_file",
      scope: "broccoli:write",
      answer: (ctx, input, { origin }) => expenses.attachReceipt(ctx, input, origin),
    }),
    agentTool({
      ...CLAIM_EXPENSES,
      name: "expenses_claim_expenses",
      scope: "broccoli:write",
      answer: (ctx, input, { origin }) => expenses.claimExpenses(ctx, input, origin),
    }),
  ];
}
