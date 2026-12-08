import { expect, it } from "vitest";

import { parsePageSpec } from "./index";

const record = { recordType: "acme.fleet.Job", recordId: { $state: "/steps/board/values/jobId" } };

it.for([
  { source: "literal", recordId: "J-1" },
  { source: "state", recordId: { $state: "/steps/board/values/jobId" } },
])("accepts History with a $source record id on a process page", ({ recordId }) => {
  const history = { type: "History", props: { recordType: "acme.fleet.Job", recordId } };
  expect(parsePage({ root: "history", elements: { history } }).problem).toBeNull();
});

it.for([
  { reason: "an extra prop", props: { ...record, filter: [] }, at: "" },
  { reason: "no record id", props: { recordType: record.recordType }, at: " at recordId" },
  { reason: "an empty record type", props: { ...record, recordType: "" }, at: " at recordType" },
])("refuses History with $reason", ({ props, at }) => {
  expect(problemWith({ type: "History", props })).toBe(`element a has invalid props${at}.`);
});

it("refuses an event binding on History", () => {
  const on = { press: { action: "result", params: { code: "done" } } };
  expect(problemWith({ type: "History", props: record, on })).toBe(
    "element a handles event press, which a History does not give.",
  );
});

function problemWith(element: unknown) {
  const result = parsePage({ root: "a", elements: { a: element } });
  expect(result.spec).toBeNull();
  return result.problem;
}

function parsePage(input: unknown) {
  return parsePageSpec(input, { kind: "process" });
}
