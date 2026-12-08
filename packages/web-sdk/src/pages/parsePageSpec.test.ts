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

  expect(parsePage({ root: "board", elements: { board: page, list } })).toEqual({
    spec: { root: "board", elements: { board: page, list: { ...list, children: [] } } },
    problem: null,
  });
});

it.for([
  { type: "Page", props: { title: "Jobs" } },
  { type: "Section", props: {} },
  { type: "Text", props: { text: "No jobs" } },
  { type: "RecordList", props: { recordType: "acme.fleet.Job", columns: ["status"] } },
  { type: "Button", props: { label: "Back" } },
  {
    type: "RecordDetail",
    props: { recordType: "acme.fleet.Job", recordId: "A", fields: ["truck"] },
  },
  { type: "Field", props: { recordType: "acme.fleet.Job", recordId: "A", field: "reference" } },
  { type: "Status", props: { recordType: "acme.fleet.Job", recordId: "A", field: "status" } },
])("accepts a $type element", (element) => {
  expect(parsePage({ root: "a", elements: { a: element } }).problem).toBeNull();
});

it("accepts an element unreachable from the root", () => {
  expect(parsePage({ root: "a", elements: { a: section, b: section } }).problem).toBeNull();
});

it.for([null, { root: 42, elements: {} }, { root: "a", elements: [] }])(
  "rejects a malformed page spec (%j)",
  (input) => {
    expect(parsePage(input)).toEqual({
      spec: null,
      problem: "is not a page spec with root and elements.",
    });
  },
);

it("rejects more than 100 elements", () => {
  const elements = Object.fromEntries(Array.from({ length: 101 }, (_, i) => [String(i), section]));
  expect(parsePage({ root: "0", elements })).toEqual({
    spec: null,
    problem: "has more than 100 elements.",
  });
});

it("rejects a missing root element", () => {
  expect(parsePage({ root: "x", elements: {} })).toEqual({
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
  expect(parsePage({ root: "constructor", elements })).toEqual({
    spec: null,
    problem: "root names element constructor, which the page does not have.",
  });
});

it("requires every child to name an own element, including on an unreachable section", () => {
  const elements = { board: section, a: { ...section, children: ["toString"] } };
  expect(parsePage({ root: "board", elements })).toEqual({
    spec: null,
    problem: "element a names child toString, which the page does not have.",
  });
});

it("keeps the selected job and the result a row gives on the board", () => {
  const jobs = {
    type: "RecordList",
    props: { ...listProps, selection: { $bindState: "/selected/jobId" } },
    on: { select: { action: "result", params: { code: "open" } } },
  };
  expect(parsePage({ root: "jobs", elements: { jobs } }).spec?.elements.jobs).toMatchObject(jobs);
});

it("accepts a job page with a person form and a button requiring update of the selected job", () => {
  const requires = { ...record, access: "update" };
  const elements = {
    job: {
      type: "Page",
      props: { title: "Job" },
      children: ["reference", "status", "details", "form", "edit", "back"],
    },
    reference: { type: "Field", props: { ...record, field: "reference" } },
    status: { type: "Status", props: { ...record, field: "status" } },
    details: { type: "RecordDetail", props: { ...record, fields: ["truck", "driver", "date"] } },
    form: form({ fields: ["driver"], state: { $bindState: "/form" } }),
    edit: { type: "Button", props: { label: "Reassign", requires } },
    back: { ...button, on: { press: { action: "result", params: { code: "back" } } } },
  };
  expect(parsePage({ root: "job", elements }).spec).toMatchObject({ root: "job", elements });
});

it.for([
  { action: "setState", params: { statePath: "/choice", value: "A" } },
  { action: "pushState", params: { statePath: "/choices", value: "A", clearStatePath: "/choice" } },
  { action: "removeState", params: { statePath: "/choices", index: 0 } },
  { action: "validateForm", params: { statePath: "/form" } },
  { action: "validateForm" },
])("keeps a Button press binding %j", (press) => {
  const back = { ...button, on: { press } };
  expect(parsePage({ root: "back", elements: { back } }).spec?.elements.back).toMatchObject(back);
});

it("accepts a repeated section whose text reads each item's name", () => {
  const elements = {
    a: { ...section, repeat: { statePath: "/items", key: "id" }, children: ["item"] },
    item: { type: "Text", props: { text: { $item: "name" } } },
  };
  expect(parsePage({ root: "a", elements }).spec).toMatchObject({ elements });
});

it("accepts a section visible when its state is true", () => {
  const a = { ...section, visible: { $state: "/open" } };
  expect(parsePage({ root: "a", elements: { a } }).spec?.elements.a).toMatchObject(a);
});

it("rejects an unreadable visibility condition", () => {
  expect(problemWith({ ...section, visible: { open: true } })).toBe(
    "element a has a visibility condition pages cannot read.",
  );
});

it("rejects a repeat without a state path", () => {
  expect(problemWith({ ...section, repeat: { items: [] } })).toBe(
    "element a repeats over something other than a state path.",
  );
});

it("accepts a child shared by two elements", () => {
  const elements = {
    a: { ...section, children: ["b", "c"] },
    b: { ...section, children: ["d"] },
    c: { ...section, children: ["d"] },
    d: { type: "Text", props: { text: "Item" } },
  };
  expect(parsePage({ root: "a", elements }).problem).toBeNull();
});

it("rejects a page whose shared children show more than 100 elements", () => {
  const sections = Array.from({ length: 10 }, (_, i) => `s${i}`);
  const texts = Array.from({ length: 10 }, (_, i) => `t${i}`);
  const elements = {
    root: { ...section, children: sections },
    ...Object.fromEntries(sections.map((key) => [key, { ...section, children: texts }])),
    ...Object.fromEntries(texts.map((key) => [key, { type: "Text", props: { text: key } }])),
  };
  expect(parsePage({ root: "root", elements })).toEqual({
    spec: null,
    problem: "shows more than 100 elements.",
  });
});

it("rejects a child named twice by one element", () => {
  const elements = { a: { ...section, children: ["b", "b"] }, b: section };
  expect(parsePage({ root: "a", elements }).problem).toBe(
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
  expect(parsePage({ root: "a", elements: { a } })).toEqual({
    spec: null,
    problem: "element a has invalid props at columns.",
  });
});

it("reports invalid props when the issue has no path", () => {
  expect(problemWith({ type: "Text", props: "hello" })).toBe("element a has invalid props.");
});

it.for([
  { type: "History", props: { recordType: "acme.fleet.Job", recordId: "J-1" } },
  { type: "Text", props: { text: "Jobs" } },
  { type: "RecordList", props: { recordType: "acme.fleet.Job", columns: ["truck"] } },
])("rejects children on $type", (leaf) => {
  const elements = { a: { ...leaf, children: ["b"] }, b: section };
  expect(parsePage({ root: "a", elements }).problem).toBe(
    `element a is a ${leaf.type}, which takes no children.`,
  );
});

it("rejects a state watcher", () => {
  expect(problemWith({ ...section, watch: {} })).toBe(
    "element a watches state, which pages do not offer.",
  );
});

it("rejects an event the button does not give", () => {
  const back = { ...button, on: { select: { action: "result", params: { code: "back" } } } };
  expect(parsePage({ root: "back", elements: { back } }).problem).toBe(
    "element back handles event select, which a Button does not give.",
  );
});

it("rejects an action pages do not offer", () => {
  const back = { ...button, on: { press: { action: "navigate", params: {} } } };
  expect(parsePage({ root: "back", elements: { back } }).problem).toBe(
    "element back runs action navigate, which pages do not offer.",
  );
});

it("names an empty result code in invalid action params", () => {
  const back = { ...button, on: { press: { action: "result", params: { code: "" } } } };
  expect(parsePage({ root: "back", elements: { back } }).problem).toBe(
    "element back has invalid action params at on.press.params.code.",
  );
});

it("refuses more than one binding on a press", () => {
  const press = [{ action: "result", params: { code: "back" } }];
  const back = { ...button, on: { press } };
  expect(parsePage({ root: "back", elements: { back } }).problem).toBe(
    "element back has invalid action params.",
  );
});

it.for([{ $bindState: "/selection" }, { $cond: true }])("rejects %j as a record id", (recordId) => {
  expect(problemWith({ type: "Field", props: { ...record, recordId, field: "reference" } })).toBe(
    "element a has invalid props at recordId.",
  );
});

it("refuses a list selection that writes the server's step values", () => {
  const jobs = {
    type: "RecordList",
    props: { ...listProps, selection: { $bindState: "/steps/board/values/jobId" } },
  };
  expect(parsePage({ root: "jobs", elements: { jobs } }).problem).toBe(
    "element jobs writes /steps/board/values/jobId, which the server fills.",
  );
});

it.for([
  { press: { action: "setState", params: { statePath: "/me", value: null } }, path: "/me" },
  { press: { action: "removeState", params: { statePath: "/steps", index: 0 } }, path: "/steps" },
  {
    press: { action: "pushState", params: { statePath: "/run/subject", value: "A" } },
    path: "/run/subject",
  },
  {
    press: {
      action: "pushState",
      params: { statePath: "/choices", value: "A", clearStatePath: "/run" },
    },
    path: "/run",
  },
])("refuses a state action writing $path", ({ press, path }) => {
  expect(problemWith({ ...button, on: { press } })).toBe(
    `element a writes ${path}, which the server fills.`,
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
  expect(parsePage({ root: "0", elements }).problem).toBe(problem);
});

it("rejects a cycle", () => {
  const elements = { a: { ...section, children: ["b"] }, b: { ...section, children: ["a"] } };
  expect(parsePage({ root: "a", elements }).problem).toBe("element a contains itself.");
});

it("requires both fields and a state binding on a record form", () => {
  const state = { $bindState: "/form" };
  expect(problemWith(form({ state }))).toBe("element a has invalid props at fields.");
  expect(problemWith(form({ fields: ["driver"] }))).toBe("element a has invalid props at state.");
});

const record = { recordType: "acme.fleet.Job", recordId: { $state: "/steps/board/values/jobId" } };
const listProps = { recordType: "acme.fleet.Job", columns: ["truck", "driver", "status"] };
const button = { type: "Button", props: { label: "Back", variant: "secondary" } };
const section = { type: "Section", props: {} };

const form = (props: object) => ({ type: "RecordForm", props: { ...record, ...props } });

function problemWith(element: unknown) {
  const result = parsePage({ root: "a", elements: { a: element } });
  expect(result.spec).toBeNull();
  return result.problem;
}

function parsePage(input: unknown) {
  return parsePageSpec(input, { kind: "process" });
}

const save = { action: "call", params: { name: "acme.fleet.save", values: {} } };
const checkState = { $bindState: "/checked" };

function appElement(element: object) {
  return parsePageSpec({ root: "part", elements: { part: element } }, { kind: "app" });
}

function savingForm(fields: string[]) {
  return { ...form({ fields, state: { $bindState: "/edit" } }), on: { change: save } };
}

it("accepts saving one form field on change", () => {
  expect(appElement(savingForm(["stops"])).problem).toBeNull();
});

it("refuses saving two form fields on change", () => {
  expect(appElement(savingForm(["stops", "status"])).problem).toContain(
    "saves each change, so it holds one field",
  );
});

it("binds a checked row to /checked before calling its action", () => {
  const list = {
    type: "RecordList",
    props: { ...listProps, checkField: "loaded", checkState },
    on: { check: save },
  };
  expect(appElement(list).spec?.elements.part).toMatchObject(list);
});

it.each([
  { name: "checkState", props: { ...listProps, checkState } },
  { name: "on.check", props: listProps, on: { check: save } },
])("requires a checkField for $name", ({ props, on }) => {
  expect(appElement({ type: "RecordList", props, on }).problem).toContain("checkField");
});

it("refuses extra keys in the checked row binding", () => {
  const props = { ...listProps, checkField: "loaded", checkState: { ...checkState, extra: true } };
  expect(appElement({ type: "RecordList", props }).problem).toContain("invalid props");
});

it("refuses a checked row binding that writes server-filled state", () => {
  const props = {
    ...listProps,
    checkField: "loaded",
    checkState: { $bindState: "/route/checked" },
  };
  expect(appElement({ type: "RecordList", props }).problem).toContain("writes /route/checked");
});
