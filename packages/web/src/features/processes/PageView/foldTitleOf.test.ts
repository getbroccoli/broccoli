import { expect, it } from "vitest";

import { foldTitleOf } from "./foldTitleOf";

it("names a folded list with its row count", () => {
  expect(foldTitleOf("Done", 3, false)).toBe("Done · 3");
});

it("marks a count that is only the first page", () => {
  expect(foldTitleOf("Done", 50, true)).toBe("Done · 50+");
});
