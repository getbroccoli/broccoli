import type { ApolloCache } from "@getbroccoli/web-sdk/data";
import { expect, it } from "vitest";

import { forgetExpenseLists } from "./cache";

it("drops the approval task list along with expenses and claims after submission or withdrawal", () => {
  const cached = new Set(["myTasks", "myExpenses", "myExpenseClaims", "expenses", "expenseClaims"]);
  const cache = {
    batch(options) {
      return options.update(cache);
    },
    evict({ fieldName }) {
      return fieldName !== undefined && cached.delete(fieldName);
    },
    gc: (): string[] => [],
  } as ApolloCache;

  forgetExpenseLists(cache, "approval");

  expect(cached).toEqual(new Set());
});
