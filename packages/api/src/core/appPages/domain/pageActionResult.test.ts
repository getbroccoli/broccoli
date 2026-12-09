import { expect, it } from "vitest";

import { pageActionResultProblem } from "./pageActionResult";

it("takes a plain object of short values", () => {
  expect(pageActionResultProblem({ name: "Van", count: 2, done: true, note: null })).toBeNull();
});

it.each([
  ["a date", new Date()],
  ["a map", new Map()],
  ["an object inheriting its keys", Object.create({ name: "Van" }) as object],
])("refuses %s, which is no plain object", (_, result) => {
  expect(pageActionResultProblem(result)).toBe("is not a plain object");
});
