import { expect, it } from "vitest";

import { parsePageSpec } from "./index";

it("accepts a folded checklist of the subject's records, newest first", () => {
  const props = {
    ...listProps,
    filter: [{ field: "truck", equals: { $state: "/run/subject" } }],
    order: { field: "date", direction: "DESC" },
    fold: { title: "Done" },
    checkField: "done",
  };
  expect(parsePage({ root: "a", elements: { a: { type: "RecordList", props } } }).problem).toBe(
    null,
  );
});

it.for(["A", { $state: "/run/subject" }])("accepts a Progress of record %j", (recordId) => {
  const progress = { type: "Progress", props: { ...progressProps, recordId } };
  expect(parsePage({ root: "a", elements: { a: progress } }).problem).toBeNull();
});

it.for([
  { change: { order: { field: "date", direction: "desc" } }, path: "order.direction" },
  { change: { order: { direction: "DESC" } }, path: "order.field" },
  { change: { fold: {} }, path: "fold.title" },
  { change: { fold: { title: "" } }, path: "fold.title" },
  { change: { fold: { title: "Done", open: true } }, path: "fold" },
  { change: { checkField: "" }, path: "checkField" },
])("refuses a record list with $change", ({ change, path }) => {
  expect(problemWith({ type: "RecordList", props: { ...listProps, ...change } })).toBe(
    `element a has invalid props at ${path}.`,
  );
});

it("refuses a Progress without a total", () => {
  const props = { ...progressProps, total: undefined };
  expect(problemWith({ type: "Progress", props })).toBe("element a has invalid props at total.");
});

it.for([{ label: "Points" }, { max: 30 }])("refuses a Progress with %j", (extra) => {
  expect(problemWith({ type: "Progress", props: { ...progressProps, ...extra } })).toBe(
    "element a has invalid props.",
  );
});

it("refuses children on a Progress", () => {
  const elements = { a: { type: "Progress", props: progressProps, children: ["b"] }, b: section };
  expect(parsePage({ root: "a", elements }).problem).toBe(
    "element a is a Progress, which takes no children.",
  );
});

it("refuses an event binding on a Progress", () => {
  const on = { press: { action: "result", params: { code: "open" } } };
  expect(problemWith({ type: "Progress", props: progressProps, on })).toBe(
    "element a handles event press, which a Progress does not give.",
  );
});

const progressProps = {
  recordType: "acme.example.Asset",
  recordId: "A",
  done: "pointsDone",
  total: "pointsTotal",
};

const listProps = { recordType: "acme.fleet.Job", columns: ["truck", "driver", "status"] };
const section = { type: "Section", props: {} };

function problemWith(element: unknown) {
  const result = parsePage({ root: "a", elements: { a: element } });
  expect(result.spec).toBeNull();
  return result.problem;
}

function parsePage(input: unknown) {
  return parsePageSpec(input, { kind: "process" });
}
