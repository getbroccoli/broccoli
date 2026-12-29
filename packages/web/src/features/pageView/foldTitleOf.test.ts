import { expect, it } from "vitest";

import { countTextOf, foldTitleOf } from "./foldTitleOf";

it("names a folded list with its row count", () => {
  expect(foldTitleOf("Done", 3, false)).toBe("Done · 3");
});

it("marks a count that is only the first page", () => {
  expect(foldTitleOf("Done", 50, true)).toBe("Done · 50+");
});

it("shows the count when all rows are loaded", () => {
  expect(countTextOf(3, false)).toBe("3");
});

it("shows a full total with no plus", () => {
  expect(foldTitleOf("Items", 15, false)).toBe("Items · 15");
});

it("adds a plus when more rows follow", () => {
  expect(countTextOf(50, true)).toBe("50+");
});
