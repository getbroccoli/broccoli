import { expect, it } from "vitest";

import { filterBarText } from "./filterBarText";

it.for([
  { kind: "date", operator: "atLeast", phrase: "on or after" },
  { kind: "date", operator: "atMost", phrase: "on or before" },
  { kind: "number", operator: "atLeast", phrase: "at least" },
  { kind: "date", operator: "between", phrase: "between" },
] as const)("a $kind field's $operator reads $phrase", ({ kind, operator, phrase }) => {
  expect(filterBarText().operator({ name: "field", label: "Field", kind }, operator)).toBe(phrase);
});
