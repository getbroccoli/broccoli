import { expect, it } from "vitest";

import { parsePageSpec, type PageKind } from "./index";

it.for<{ kind: PageKind; action: string; params: object }>([
  { kind: "app", action: "result", params: { code: "done" } },
  { kind: "process", action: "call", params: { name: "acme.fleet.save", values: {} } },
  { kind: "process", action: "navigate", params: { page: "/jobs" } },
])("refuses action $action on a $kind page", ({ kind, action, params }) => {
  const elements = { a: { ...button, on: { press: { action, params } } } };
  expect(parsePageSpec({ root: "a", elements }, { kind }).problem).toBe(
    `element a runs action ${action}, which pages do not offer.`,
  );
});

it.for<{ kind: PageKind; action: string; params: object }>([
  { kind: "process", action: "result", params: { code: "done" } },
  { kind: "app", action: "navigate", params: { page: "/jobs/:job", params: { job: "J-1" } } },
  {
    kind: "app",
    action: "call",
    params: {
      name: "acme.fleet.renameJob",
      values: { jobId: { $state: "/route/job/id" }, name: "J-2" },
      then: { navigate: { page: "/jobs/:job", params: { job: { $result: "name" } } } },
    },
  },
  { kind: "app", action: "setState", params: { statePath: "/open", value: true } },
])("accepts action $action on a $kind page", ({ kind, action, params }) => {
  const elements = { a: { ...button, on: { press: { action, params } } } };
  expect(parsePageSpec({ root: "a", elements }, { kind }).problem).toBeNull();
});

it("refuses $result in a navigate outside a call's then", () => {
  const press = {
    action: "navigate",
    params: { page: "/jobs/:job", params: { job: { $result: "name" } } },
  };
  expect(parseAppPage({ root: "a", elements: { a: { ...button, on: { press } } } }).problem).toBe(
    "element a has invalid action params at on.press.params.params.job.",
  );
});

it("accepts a page with a dynamic title, a subtitle, header buttons and a side column", () => {
  const elements = {
    page: {
      type: "Page",
      props: { title: { $state: "/route/job/title" }, subtitle: "Job" },
      slots: { actions: ["new"], side: ["details"] },
      children: ["list"],
    },
    new: button,
    details: section,
    list: { type: "RecordList", props: { ...listProps, selectionField: "reference" } },
  };
  expect(parseAppPage({ root: "page", elements }).spec?.elements.page).toEqual(elements.page);
});

it("refuses a slot the component does not offer", () => {
  const elements = { a: { ...section, slots: { side: ["b"] } }, b: section };
  expect(parseAppPage({ root: "a", elements }).problem).toBe(
    "element a fills slot side, which a Section does not offer.",
  );
});

it("refuses a header slot holding anything but buttons", () => {
  const elements = { a: { ...page, slots: { actions: ["b"] } }, b: section };
  expect(parseAppPage({ root: "a", elements }).problem).toBe(
    "element a puts b in slot actions, which takes only Button.",
  );
});

it("refuses a missing slot child", () => {
  const elements = { a: { ...page, slots: { side: ["b"] } } };
  expect(parseAppPage({ root: "a", elements }).problem).toBe(
    "element a names child b, which the page does not have.",
  );
});

it("counts slot children in the cycle check", () => {
  const elements = { a: { ...page, slots: { side: ["b"] } }, b: { ...section, children: ["a"] } };
  expect(parseAppPage({ root: "a", elements }).problem).toBe("element a contains itself.");
});

it("counts slot children in the element limit", () => {
  const sections = Array.from({ length: 10 }, (_, i) => `s${i}`);
  const texts = Array.from({ length: 10 }, (_, i) => `t${i}`);
  const elements = {
    a: { ...page, slots: { side: sections } },
    ...Object.fromEntries(sections.map((key) => [key, { ...section, children: texts }])),
    ...Object.fromEntries(texts.map((key) => [key, { type: "Text", props: { text: key } }])),
  };
  expect(parseAppPage({ root: "a", elements }).problem).toBe("shows more than 100 elements.");
});

it("refuses a page writing the route the server fills", () => {
  const props = { ...listProps, selection: { $bindState: "/route/job" } };
  expect(parseAppPage({ root: "a", elements: { a: { type: "RecordList", props } } }).problem).toBe(
    "element a writes /route/job, which the server fills.",
  );
});

it.for([
  { requires: { recordType: "acme.fleet.Job", access: "create" }, problem: null },
  {
    requires: { recordType: "acme.fleet.Job", recordId: "A", access: "create" },
    problem: "element a has invalid props at requires.",
  },
])("checks a button requiring create ($requires.access)", ({ requires, problem }) => {
  const element = { ...button, props: { ...button.props, requires } };
  expect(parseAppPage({ root: "a", elements: { a: element } }).problem).toBe(problem);
});

it("accepts a dialog a header button opens, with a form and a save button", () => {
  const elements = {
    page: { ...page, slots: { actions: ["new"] }, children: ["newJob"] },
    new: {
      ...button,
      on: { press: { action: "setState", params: { statePath: "/dialog/newJob", value: true } } },
    },
    newJob: { ...dialog, slots: { actions: ["save"] }, children: ["form"] },
    form: {
      type: "InputForm",
      props: {
        state: { $bindState: "/newJob" },
        inputs: [{ name: "name", label: "Name", kind: "text" }],
      },
    },
    save: {
      ...button,
      on: {
        press: {
          action: "call",
          params: { name: "acme.fleet.addJob", values: { name: { $state: "/newJob/name" } } },
        },
      },
    },
  };
  expect(parseAppPage({ root: "page", elements }).spec?.elements.newJob).toEqual(elements.newJob);
});

it("refuses a dialog whose open is not bound to page state", () => {
  const element = { ...dialog, props: { ...dialog.props, open: true } };
  expect(parseAppPage({ root: "d", elements: { d: element } }).problem).toBe(
    "element d has invalid props at open.",
  );
});

it.for(["open", "form"])("refuses a dialog binding %s to the route the server fills", (prop) => {
  const element = { ...dialog, props: { ...dialog.props, [prop]: { $bindState: "/route/job" } } };
  expect(parseAppPage({ root: "d", elements: { d: element } }).problem).toBe(
    "element d writes /route/job, which the server fills.",
  );
});

it.for([
  ["/newJob/open", "/newJob"],
  ["/newJob", "/newJob"],
  ["/newJob", "/newJob/form"],
])("refuses a dialog whose open %s and form %s overlap", ([open, form]) => {
  const props = { ...dialog.props, open: { $bindState: open }, form: { $bindState: form } };
  expect(parseAppPage({ root: "d", elements: { d: { ...dialog, props } } }).problem).toBe(
    "element d keeps its open and form states in one place, which neither can share.",
  );
});

it("refuses a dialog footer holding anything but buttons", () => {
  const elements = { d: { ...dialog, slots: { actions: ["s"] } }, s: section };
  expect(parseAppPage({ root: "d", elements }).problem).toBe(
    "element d puts s in slot actions, which takes only Button.",
  );
});

it("refuses a dialog on a process page", () => {
  expect(parsePageSpec({ root: "d", elements: { d: dialog } }, { kind: "process" }).problem).toBe(
    "element d is a Dialog, which is only for pages in the main layout.",
  );
});

it("counts a dialog's children in the element limit", () => {
  const sections = Array.from({ length: 10 }, (_, i) => `s${i}`);
  const texts = Array.from({ length: 10 }, (_, i) => `t${i}`);
  const elements = {
    a: { ...page, children: ["d"] },
    d: { ...dialog, children: sections },
    ...Object.fromEntries(sections.map((key) => [key, { ...section, children: texts }])),
    ...Object.fromEntries(texts.map((key) => [key, { type: "Text", props: { text: key } }])),
  };
  expect(parseAppPage({ root: "a", elements }).problem).toBe("shows more than 100 elements.");
});

const page = { type: "Page", props: { title: "Jobs" } };

function parseAppPage(input: unknown) {
  return parsePageSpec(input, { kind: "app" });
}

const listProps = { recordType: "acme.fleet.Job", columns: ["truck", "driver", "status"] };
const button = { type: "Button", props: { label: "Back", variant: "secondary" } };
const section = { type: "Section", props: {} };
const dialog = {
  type: "Dialog",
  props: {
    title: "New job",
    open: { $bindState: "/dialog/newJob" },
    form: { $bindState: "/newJob" },
  },
};

it.for([
  { source: "literal", recordId: "J-1" },
  { source: "state", recordId: { $state: "/route/job/id" } },
])("accepts History with a $source record id on an app page", ({ recordId }) => {
  const history = { type: "History", props: { recordType: "acme.fleet.Job", recordId } };
  expect(parseAppPage({ root: "history", elements: { history } }).problem).toBeNull();
});
