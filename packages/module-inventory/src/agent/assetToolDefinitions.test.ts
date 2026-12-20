import { expect, it } from "vitest";

import { findAssetsInput } from "./assetToolDefinitions";

it("refuses a blank, oversized or badly paged asset search", () => {
  expect(findAssetsInput.safeParse({ query: " " }).success).toBe(false);
  expect(findAssetsInput.safeParse({ query: "a".repeat(101) }).success).toBe(false);
  expect(findAssetsInput.safeParse({ query: "42", first: 0 }).success).toBe(false);
  expect(findAssetsInput.safeParse({ query: "42", first: 51 }).success).toBe(false);
  expect(findAssetsInput.safeParse({ query: "42", first: 1.5 }).success).toBe(false);
  expect(findAssetsInput.safeParse({ query: "  42  " })).toEqual({
    success: true,
    data: { query: "42" },
  });
});
