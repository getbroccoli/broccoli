import type { AgentToolPart } from "@getbroccoli/sdk/agents";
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
import { createExpenseAgentToolService } from "./expenseToolService";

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
  return {
    instruction:
      "Act as the person. List categories with expenses_list_categories, expenses with expenses_list_my_expenses and claims with expenses_list_my_claims, read one claim with expenses_read_claim, add a receipt expense with expenses_add_expense or mileage with expenses_add_mileage, add a receipt image with expenses_attach_file, and submit with expenses_claim_expenses. Decisions use the task tools. Paying claims and Expenses settings are not available to you.",
    scopes: {
      expenses_list_categories: { scope: "broccoli:read" },
      expenses_list_my_expenses: { scope: "broccoli:read" },
      expenses_list_my_claims: { scope: "broccoli:read" },
      expenses_read_claim: { scope: "broccoli:read" },
      expenses_add_expense: { scope: "broccoli:write" },
      expenses_add_mileage: { scope: "broccoli:write" },
      expenses_attach_file: { scope: "broccoli:write" },
      expenses_claim_expenses: { scope: "broccoli:write" },
    },
    register(server, ctx, run, call) {
      const origin = call.origin;
      server.registerTool("expenses_list_categories", LIST_CATEGORIES, () =>
        run({ tool: "expenses_list_categories", answer: () => expenses.listCategories(ctx) }),
      );
      server.registerTool("expenses_list_my_expenses", LIST_MY_EXPENSES, (page) =>
        run({
          tool: "expenses_list_my_expenses",
          answer: () => expenses.listMyExpenses(ctx, origin, page),
        }),
      );
      server.registerTool("expenses_list_my_claims", LIST_MY_CLAIMS, (page) =>
        run({
          tool: "expenses_list_my_claims",
          answer: () => expenses.listMyClaims(ctx, origin, page),
        }),
      );
      server.registerTool("expenses_read_claim", READ_CLAIM, ({ claimId }) =>
        run({
          tool: "expenses_read_claim",
          answer: () => expenses.readClaim(ctx, claimId, origin),
        }),
      );
      server.registerTool("expenses_add_expense", ADD_EXPENSE, (input) =>
        run({
          tool: "expenses_add_expense",
          answer: () => expenses.addExpense(ctx, input, origin),
        }),
      );
      server.registerTool("expenses_add_mileage", ADD_MILEAGE, (input) =>
        run({
          tool: "expenses_add_mileage",
          answer: () => expenses.addMileage(ctx, input, origin),
        }),
      );
      server.registerTool("expenses_attach_file", ATTACH_FILE, (input) =>
        run({
          tool: "expenses_attach_file",
          answer: () => expenses.attachReceipt(ctx, input, origin),
        }),
      );
      server.registerTool("expenses_claim_expenses", CLAIM_EXPENSES, (input) =>
        run({
          tool: "expenses_claim_expenses",
          answer: () => expenses.claimExpenses(ctx, input, origin),
        }),
      );
    },
  };
}
