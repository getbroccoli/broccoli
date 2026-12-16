import { expect, it } from "vitest";

import { parsePageSpec } from "./index";

it("accepts a Button in a RecordList's actions slot", () => {
  const listWithActions = { ...list, slots: { actions: ["add"] } };
  const elements = {
    list: listWithActions,
    add: { type: "Button", props: { label: "Add job" } },
  };

  const parsed = parsePageSpec({ root: "list", elements }, { kind: "app" });

  expect(parsed.spec?.elements.list).toMatchObject(listWithActions);
});

it("refuses a Text in a RecordList's actions slot", () => {
  const elements = {
    list: { ...list, slots: { actions: ["notes"] } },
    notes: { type: "Text", props: { text: "Notes" } },
  };

  expect(parsePageSpec({ root: "list", elements }, { kind: "app" }).problem).toBe(
    "element list puts notes in slot actions, which takes only Button, Menu.",
  );
});

it("refuses a Menu in a Dialog's actions slot", () => {
  const elements = {
    dialog: {
      type: "Dialog",
      props: { title: "Edit job", open: { $bindState: "/dialog/open" } },
      slots: { actions: ["menu"] },
    },
    menu: { type: "Menu", props: {}, children: ["rename"] },
    rename: { type: "Button", props: { label: "Rename" } },
  };

  expect(parsePageSpec({ root: "dialog", elements }, { kind: "app" }).problem).toBe(
    "element dialog puts menu in slot actions, which takes only Button.",
  );
});

it("refuses a Menu keyed by an empty string in a Page's side slot", () => {
  const elements = {
    page: { type: "Page", props: { title: "Jobs" }, slots: { side: [""] } },
    "": { type: "Menu", props: {}, children: ["close"] },
    close: { type: "Button", props: { label: "Close jobs" } },
  };

  const { problem } = parsePageSpec({ root: "page", elements }, { kind: "app" });
  expect(problem).toContain("slot side");
  expect(problem).toContain("Menu");
  expect(problem).toContain('""');
});

it("refuses a Text child in a Menu the Page does not reference", () => {
  const elements = {
    page: { type: "Page", props: { title: "Jobs" } },
    menu: { type: "Menu", props: {}, children: ["notes"] },
    notes: { type: "Text", props: { text: "Notes" } },
  };

  expect(parsePageSpec({ root: "page", elements }, { kind: "app" }).problem).toContain("notes");
});

it("refuses a RecordList with bulkSelection and checkField", () => {
  const elements = {
    list: {
      ...list,
      props: { ...list.props, bulkSelection: { $bindState: "/picked" }, checkField: "done" },
    },
  };

  expect(parsePageSpec({ root: "list", elements }, { kind: "app" }).problem).toBe(
    "element list has both bulkSelection and checkField; a list has one checkbox column.",
  );
});

it("refuses a RecordList with bulkActions but no bulkSelection", () => {
  const elements = {
    list: { ...list, slots: { bulkActions: ["close"] } },
    close: { type: "Button", props: { label: "Close jobs" } },
  };

  expect(parsePageSpec({ root: "list", elements }, { kind: "app" }).problem).toMatch(
    /\bbulkActions\b.*\bbulkSelection\b/,
  );
});

it("parses a RecordList's bulkSetFields with bulkSelection", () => {
  const props = {
    ...list.props,
    bulkSelection: { $bindState: "/picked" },
    bulkSetFields: ["status", "driver"],
  };
  const elements = { list: { ...list, props } };

  const { spec } = parsePageSpec({ root: "list", elements }, { kind: "app" });

  expect(spec?.elements.list?.props).toMatchObject({ bulkSetFields: ["status", "driver"] });
});

it("refuses a RecordList with bulkSetFields but no bulkSelection", () => {
  const props = { ...list.props, bulkSetFields: ["status"] };
  const elements = { list: { ...list, props } };

  const { problem } = parsePageSpec({ root: "list", elements }, { kind: "app" });

  expect(problem).toContain("bulkSetFields");
  expect(problem).toContain("bulkSelection");
});

it.each([
  { invalid: "an empty bulkSetFields list", bulkSetFields: [] },
  { invalid: "a duplicate bulkSetFields name", bulkSetFields: ["status", "status"] },
])("refuses a RecordList with $invalid", ({ bulkSetFields }) => {
  const props = { ...list.props, bulkSelection: { $bindState: "/picked" }, bulkSetFields };
  const elements = { list: { ...list, props } };

  const { problem } = parsePageSpec({ root: "list", elements }, { kind: "app" });

  expect(problem).toContain("bulkSetFields");
});

it("refuses a RecordList with bulk actions bound to an empty bulkSelection path", () => {
  const elements = {
    list: {
      ...list,
      props: { ...list.props, bulkSelection: { $bindState: "" } },
      slots: { bulkActions: ["close"] },
    },
    close: { type: "Button", props: { label: "Close jobs" } },
  };

  expect(parsePageSpec({ root: "list", elements }, { kind: "app" }).problem).toContain(
    "bulkSelection",
  );
});

it.each(["/picked", "/picked/ids"])(
  "refuses bulkSelection at %s overlapping selection at /picked",
  (path) => {
    const props = {
      ...list.props,
      selection: { $bindState: "/picked" },
      bulkSelection: { $bindState: path },
    };
    const elements = { list: { ...list, props } };

    const { problem } = parsePageSpec({ root: "list", elements }, { kind: "app" });
    expect(problem).toContain("selection");
    expect(problem).toContain("bulkSelection");
    expect(problem).toMatch(/overlap/i);
  },
);

it.each([
  ["/picked", "/picked"],
  ["/picked", "/picked/ids"],
  ["/picked/ids", "/picked"],
])("refuses two lists with overlapping bulkSelection paths %s and %s", (first, second) => {
  const { problem } = parsePageSpec(twoBulkLists(first, second), { kind: "app" });

  expect(problem).toContain("openJobs");
  expect(problem).toContain("closedJobs");
  expect(problem).toContain("bulkSelection");
});

it("accepts two lists with independent bulkSelection paths", () => {
  const { problem } = parsePageSpec(twoBulkLists("/picked/open", "/picked/opened"), {
    kind: "app",
  });
  expect(problem).toBeNull();
});

it("accepts a Menu in the list's bulk actions and the page's actions", () => {
  const elements = {
    page: {
      type: "Page",
      props: { title: "Jobs" },
      slots: { actions: ["menu"] },
      children: ["list"],
    },
    list: {
      ...list,
      props: {
        ...list.props,
        selection: { $bindState: "/current" },
        bulkSelection: { $bindState: "/picked" },
      },
      slots: { bulkActions: ["menu"] },
    },
    menu: { type: "Menu", props: {}, children: ["close"] },
    close: { type: "Button", props: { label: "Close jobs", variant: "destructive" } },
  };
  expect(parsePageSpec({ root: "page", elements }, { kind: "app" }).problem).toBeNull();
});

it.each([1, 7])("refuses a RecordList with %i views", (count) => {
  const views = Array.from({ length: count }, (_, index) => ({ name: `View ${index + 1}` }));
  const elements = { list: { ...list, props: { ...list.props, views } } };

  expect(parsePageSpec({ root: "list", elements }, { kind: "app" }).spec).toBeNull();
});

it("refuses two views with the same slug", () => {
  const views = [{ name: "All jobs" }, { name: "ALL-JOBS!" }];
  const elements = { list: { ...list, props: { ...list.props, views } } };

  expect(parsePageSpec({ root: "list", elements }, { kind: "app" }).problem).toBe(
    "element list has two views named all-jobs.",
  );
});

it("refuses a second list with views or a toolbar", () => {
  const elements = {
    page: { type: "Page", props: { title: "Jobs" }, children: ["list", "other"] },
    list: { ...list, props: { ...list.props, views: [{ name: "All" }, { name: "Planned" }] } },
    other: { ...list, props: { ...list.props, toolbar: true } },
  };

  expect(parsePageSpec({ root: "page", elements }, { kind: "app" }).problem).toBe(
    "element other is a second list with views, a toolbar or a filter bar; a page has at most one.",
  );
});

it("refuses a view condition that reads page state", () => {
  const views = [
    { name: "All jobs" },
    { name: "Mine", filter: [{ field: "status", equals: { $state: "/me" } }] },
  ];
  const elements = { list: { ...list, props: { ...list.props, views } } };

  expect(parsePageSpec({ root: "list", elements }, { kind: "app" }).problem).toBe(
    "element list has a view condition that reads page state on field status; put it on the list's filter.",
  );
});

it("accepts a view condition filtering with notIn", () => {
  const views = [
    { name: "All jobs" },
    { name: "Planned", filter: [{ field: "status", notIn: ["planned"] }] },
  ];
  const elements = { list: { ...list, props: { ...list.props, views } } };

  expect(parsePageSpec({ root: "list", elements }, { kind: "app" }).problem).toBeNull();
});

it("refuses a view condition that reads page state in notIn", () => {
  const views = [
    { name: "All jobs" },
    { name: "Mine", filter: [{ field: "status", notIn: [{ $state: "/me" }] }] },
  ];
  const elements = { list: { ...list, props: { ...list.props, views } } };

  expect(parsePageSpec({ root: "list", elements }, { kind: "app" }).problem).toBe(
    "element list has a view condition that reads page state on field status; put it on the list's filter.",
  );
});

it("refuses a second list with a filter bar", () => {
  const elements = {
    page: { type: "Page", props: { title: "Jobs" }, children: ["list", "other"] },
    list: { ...list, props: { ...list.props, views: [{ name: "All" }, { name: "Planned" }] } },
    other: { ...list, props: { ...list.props, filterBar: true } },
  };

  expect(parsePageSpec({ root: "page", elements }, { kind: "app" }).problem).toBe(
    "element other is a second list with views, a toolbar or a filter bar; a page has at most one.",
  );
});

it.each([
  {
    toolbar: true,
    problem:
      "element list shows more than once; a page has at most one list with views, a toolbar or a filter bar.",
  },
  { toolbar: false, problem: null },
])("checks a list shared by two sections with toolbar=$toolbar", ({ toolbar, problem }) => {
  const elements = {
    page: { type: "Page", props: { title: "Jobs" }, children: ["first", "second"] },
    first: { type: "Section", props: {}, children: ["list"] },
    second: { type: "Section", props: {}, children: ["list"] },
    list: { ...list, props: { ...list.props, toolbar } },
  };

  expect(parsePageSpec({ root: "page", elements }, { kind: "app" }).problem).toBe(problem);
});

it.each([
  {
    toolbar: true,
    problem:
      "element list shows more than once; a page has at most one list with views, a toolbar or a filter bar.",
  },
  { toolbar: false, problem: null },
])("checks a list in a repeated section with toolbar=$toolbar", ({ toolbar, problem }) => {
  const elements = {
    section: { type: "Section", props: {}, repeat: { statePath: "/items" }, children: ["list"] },
    list: { ...list, props: { ...list.props, toolbar } },
  };

  expect(parsePageSpec({ root: "section", elements }, { kind: "app" }).problem).toBe(problem);
});

it("parses a RecordList without views, a toolbar or optional columns as before", () => {
  const parsed = parsePageSpec({ root: "list", elements: { list } }, { kind: "app" });

  expect(parsed).toStrictEqual({
    spec: { root: "list", elements: { list: { ...list, children: [] } } },
    problem: null,
  });
});

const list = {
  type: "RecordList",
  props: { recordType: "acme.fleet.Job", columns: ["reference"] },
};

function twoBulkLists(openPath: string, closedPath: string) {
  const bulkList = (path: string) => ({
    ...list,
    props: { ...list.props, bulkSelection: { $bindState: path } },
  });
  return {
    root: "page",
    elements: {
      page: { type: "Page", props: { title: "Jobs" }, children: ["openJobs", "closedJobs"] },
      openJobs: bulkList(openPath),
      closedJobs: bulkList(closedPath),
    },
  };
}
