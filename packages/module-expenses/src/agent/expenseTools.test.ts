import { expect, test } from "vitest";

import { expenseAgentTools } from "./expenseTools";

const TOOLS = [
  "expenses_list_categories",
  "expenses_list_my_expenses",
  "expenses_list_my_claims",
  "expenses_read_claim",
  "expenses_add_expense",
  "expenses_add_mileage",
  "expenses_attach_file",
  "expenses_claim_expenses",
] as const;

test("offers the person's own expense tools and nothing for paying or settings", () => {
  const names: string[] = [];
  const part = expenseAgentTools({
    expenses: {} as never,
    claims: {} as never,
    records: {} as never,
    categories: {} as never,
  });

  part.register(
    { registerTool: (name: string) => void names.push(name) } as never,
    {} as never,
    (() => Promise.resolve({})) as never,
    { origin: "https://broccoli.example.com" },
  );

  expect(Object.keys(part.scopes)).toEqual([...TOOLS]);
  expect(names).toEqual([...TOOLS]);
  expect(part.scopes).toEqual({
    expenses_list_categories: { scope: "broccoli:read" },
    expenses_list_my_expenses: { scope: "broccoli:read" },
    expenses_list_my_claims: { scope: "broccoli:read" },
    expenses_read_claim: { scope: "broccoli:read" },
    expenses_add_expense: { scope: "broccoli:write" },
    expenses_add_mileage: { scope: "broccoli:write" },
    expenses_attach_file: { scope: "broccoli:write" },
    expenses_claim_expenses: { scope: "broccoli:write" },
  });
  expect(part.instruction).toContain("task tools");
  expect(part.instruction).toContain("Expenses settings");
});
