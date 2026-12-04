import { expect, it } from "vitest";

import { parsePageSpec } from "./index";

it("returns the fleet board with empty children on its record list", () => {
  const page = { type: "Page", props: { title: "Jobs today" }, children: ["list"] };
  const list = {
    type: "RecordList",
    props: {
      recordType: "acme.fleet.Job",
      columns: ["truck", "driver", "status"],
      filter: [{ field: "date", from: "$today", to: "$today" }],
    },
  };

  expect(parsePageSpec({ root: "board", elements: { board: page, list } })).toEqual({
    spec: { root: "board", elements: { board: page, list: { ...list, children: [] } } },
    problem: null,
  });
});

it.for([
  { type: "Page", props: { title: "Jobs" } },
  { type: "Section", props: {} },
  { type: "Text", props: { text: "No jobs" } },
  { type: "RecordList", props: { recordType: "acme.fleet.Job", columns: ["status"] } },
])("accepts a $type element", (element) => {
  expect(parsePageSpec({ root: "a", elements: { a: element } }).problem).toBeNull();
});

it("accepts an element unreachable from the root", () => {
  expect(parsePageSpec({ root: "a", elements: { a: section, b: section } }).problem).toBeNull();
});

it.for([null, { root: 42, elements: {} }, { root: "a", elements: [] }])(
  "rejects a malformed page spec (%j)",
  (input) => {
    expect(parsePageSpec(input)).toEqual({
      spec: null,
      problem: "is not a page spec with root and elements.",
    });
  },
);

it("rejects more than 100 elements", () => {
  const elements = Object.fromEntries(Array.from({ length: 101 }, (_, i) => [String(i), section]));
  expect(parsePageSpec({ root: "0", elements })).toEqual({
    spec: null,
    problem: "has more than 100 elements.",
  });
});

it("rejects a missing root element", () => {
  expect(parsePageSpec({ root: "x", elements: {} })).toEqual({
    spec: null,
    problem: "root names element x, which the page does not have.",
  });
});

it("rejects a missing child", () => {
  expect(problemWith({ ...section, children: ["b"] })).toBe(
    "element a names child b, which the page does not have.",
  );
});

it("requires the root to name an own element before checking children", () => {
  const elements = { a: { ...section, children: ["missing"] } };
  expect(parsePageSpec({ root: "constructor", elements })).toEqual({
    spec: null,
    problem: "root names element constructor, which the page does not have.",
  });
});

it("requires every child to name an own element, including on an unreachable section", () => {
  const elements = { board: section, a: { ...section, children: ["toString"] } };
  expect(parsePageSpec({ root: "board", elements })).toEqual({
    spec: null,
    problem: "element a names child toString, which the page does not have.",
  });
});

it("rejects a repeated section", () => {
  const elements = {
    a: { ...section, repeat: { statePath: "/items" }, children: ["item"] },
    item: { type: "Text", props: { text: "Item" } },
  };
  expect(parsePageSpec({ root: "a", elements }).problem).toBe(
    "element a repeats, which pages do not offer yet.",
  );
});

it("rejects a visibility condition", () => {
  const elements = { a: { ...section, visible: { $state: "/open" } } };
  expect(parsePageSpec({ root: "a", elements }).problem).toBe(
    "element a shows on a condition, which pages do not offer yet.",
  );
});

it("accepts a child shared by two elements", () => {
  const elements = {
    a: { ...section, children: ["b", "c"] },
    b: { ...section, children: ["d"] },
    c: { ...section, children: ["d"] },
    d: { type: "Text", props: { text: "Item" } },
  };
  expect(parsePageSpec({ root: "a", elements }).problem).toBeNull();
});

it("rejects a page whose shared children show more than 100 elements", () => {
  const sections = Array.from({ length: 10 }, (_, i) => `s${i}`);
  const texts = Array.from({ length: 10 }, (_, i) => `t${i}`);
  const elements = {
    root: { ...section, children: sections },
    ...Object.fromEntries(sections.map((key) => [key, { ...section, children: texts }])),
    ...Object.fromEntries(texts.map((key) => [key, { type: "Text", props: { text: key } }])),
  };
  expect(parsePageSpec({ root: "root", elements })).toEqual({
    spec: null,
    problem: "shows more than 100 elements.",
  });
});

it("rejects a child named twice by one element", () => {
  const elements = { a: { ...section, children: ["b", "b"] }, b: section };
  expect(parsePageSpec({ root: "a", elements }).problem).toBe(
    "element a names child b more than once.",
  );
});

it("rejects a component outside the catalog", () => {
  expect(problemWith({ type: "Chart", props: {} })).toBe(
    "element a is a Chart, which the page catalog does not offer.",
  );
});

it("names the first invalid prop", () => {
  expect(
    problemWith({ type: "RecordList", props: { recordType: "acme.fleet.Job", columns: [] } }),
  ).toBe("element a has invalid props at columns.");
});

it.for([
  { reason: "duplicate columns", columns: ["status", "status"] },
  { reason: "more than 100 columns", columns: Array.from({ length: 101 }, (_, i) => `field${i}`) },
])("rejects a record list with $reason", ({ columns }) => {
  const a = { type: "RecordList", props: { recordType: "acme.fleet.Job", columns } };
  expect(parsePageSpec({ root: "a", elements: { a } })).toEqual({
    spec: null,
    problem: "element a has invalid props at columns.",
  });
});

it("reports invalid props when the issue has no path", () => {
  expect(problemWith({ type: "Text", props: "hello" })).toBe("element a has invalid props.");
});

it.for([
  { type: "Text", props: { text: "Jobs" } },
  { type: "RecordList", props: { recordType: "acme.fleet.Job", columns: ["truck"] } },
])("rejects children on $type", (leaf) => {
  const elements = { a: { ...leaf, children: ["b"] }, b: section };
  expect(parsePageSpec({ root: "a", elements }).problem).toBe(
    `element a is a ${leaf.type}, which takes no children.`,
  );
});

it.for(["on", "watch"])("rejects an action declared with %s", (key) => {
  expect(problemWith({ ...section, [key]: {} })).toBe(
    "element a has an action, which pages do not offer yet.",
  );
});

it("rejects a computed value inside a nested filter", () => {
  const props = {
    recordType: "acme.fleet.Job",
    columns: ["status"],
    filter: [{ field: "status", equals: { $computed: "state" } }],
  };
  expect(problemWith({ type: "RecordList", props })).toBe(
    "element a computes a value, which pages do not allow.",
  );
});

it.for([
  { depth: 8, problem: null },
  { depth: 9, problem: "nests elements more than 8 deep." },
])("checks the nesting limit at depth $depth", ({ depth, problem }) => {
  const elements = Object.fromEntries(
    Array.from({ length: depth }, (_, i) => [
      String(i),
      { ...section, children: i + 1 < depth ? [String(i + 1)] : [] },
    ]),
  );
  expect(parsePageSpec({ root: "0", elements }).problem).toBe(problem);
});

it("rejects a cycle", () => {
  const elements = { a: { ...section, children: ["b"] }, b: { ...section, children: ["a"] } };
  expect(parsePageSpec({ root: "a", elements }).problem).toBe("element a contains itself.");
});

const section = { type: "Section", props: {} };

function problemWith(element: unknown) {
  const result = parsePageSpec({ root: "a", elements: { a: element } });
  expect(result.spec).toBeNull();
  return result.problem;
}
