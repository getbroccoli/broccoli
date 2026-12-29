import type { CalendarDate } from "@getbroccoli/sdk/dates";
import { expect, it } from "vitest";

import { everyClauseHolds, type ValueClause } from "./valueClauses";

const TODAY = "2027-03-01" as CalendarDate;

it.each<{ clause: ValueClause; value: string | null; holds: boolean }>([
  { clause: { field: "x", in: ["a", "b"] }, value: "b", holds: true },
  { clause: { field: "x", in: ["a", "b"] }, value: null, holds: false },
  { clause: { field: "x", notIn: ["a"] }, value: null, holds: true },
  { clause: { field: "x", notIn: ["a"] }, value: "a", holds: false },
  { clause: { field: "x", withinDays: 14 }, value: "2027-03-14", holds: true },
  { clause: { field: "x", withinDays: 14 }, value: "2027-03-15", holds: false },
  { clause: { field: "x", withinDays: 14 }, value: null, holds: false },
])("$clause is $holds for $value", ({ clause, value, holds }) => {
  expect(everyClauseHolds([clause], { x: value }, TODAY)).toBe(holds);
});

it("needs every clause to hold", () => {
  const clauses = [
    { field: "from", notIn: ["needs_replacement"] },
    { field: "to", in: ["needs_replacement"] },
  ];

  expect(everyClauseHolds(clauses, { from: "planned", to: "needs_replacement" }, TODAY)).toBe(true);
  expect(everyClauseHolds(clauses, { from: "planned", to: "active" }, TODAY)).toBe(false);
});
