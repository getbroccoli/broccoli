import { expect, it } from "vitest";

import { parsePageSpec } from "./index";

it("accepts a Markdown element on a record field read from the state", () => {
  const notes = { type: "Markdown", props: { ...record, field: "notes" } };

  expect(
    parsePageSpec({ root: "notes", elements: { notes } }, { kind: "process" }).problem,
  ).toBeNull();
});

it.for([
  { reason: "a text of its own", props: { recordId: "A", field: "notes", text: "# Hi" }, at: "" },
  { reason: "an empty field", props: { recordId: "A", field: "" }, at: " at field" },
  { reason: "no record id", props: { field: "notes" }, at: " at recordId" },
])("rejects a Markdown element with $reason", ({ props, at }) => {
  const notes = { type: "Markdown", props: { recordType: "acme.fleet.Job", ...props } };

  expect(problemWith(notes)).toBe(`element a has invalid props${at}.`);
});

const record = { recordType: "acme.fleet.Job", recordId: { $state: "/steps/board/values/jobId" } };

function problemWith(element: unknown) {
  const result = parsePageSpec({ root: "a", elements: { a: element } }, { kind: "process" });
  expect(result.spec).toBeNull();
  return result.problem;
}
