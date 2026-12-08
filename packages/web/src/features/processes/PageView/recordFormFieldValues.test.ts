import { expect, it } from "vitest";
import { numberCommit, isFieldEditable } from "./recordFormFieldValues";

it.each([
  { reason: "commits a changed number", draft: "3", current: 8, result: 3 },
  { reason: "clears a number", draft: "", current: 8, result: null },
  { reason: "skips an unchanged number", draft: "3", current: 3, result: undefined },
  { reason: "skips invalid text", draft: "abc", current: 8, result: undefined },
])("$reason", ({ draft, current, result }) => {
  expect(numberCommit(draft, current)).toBe(result);
});

it.each([
  { field: "assignee", allowed: true },
  { field: "points", allowed: false },
])("allows editing $field: $allowed", ({ field, allowed }) => {
  expect(isFieldEditable(field, ["assignee"])).toBe(allowed);
});
