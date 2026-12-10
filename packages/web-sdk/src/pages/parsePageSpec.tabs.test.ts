import { expect, it } from "vitest";

import { parsePageSpec } from "./index";

it.each(["app", "process"] as const)("accepts two tabs on a page of kind %s", (kind) => {
  const parsed = parsePageSpec({ root: "tabs", elements: twoTabs }, { kind });

  expect(parsed.spec?.elements).toMatchObject(twoTabs);
});

it("refuses a child of Tabs that is a Text", () => {
  const elements = { ...twoTabs, bookings: { type: "Text", props: { text: "Bookings" } } };

  expect(parsePageSpec({ root: "tabs", elements }, { kind: "app" }).problem).toBe(
    "element tabs names child bookings, which is a Text; a Tabs takes only Tab children.",
  );
});

it("refuses a Tab outside a Tabs", () => {
  const elements = {
    page: { type: "Page", props: { title: "Jobs" }, children: ["overview"] },
    overview: twoTabs.overview,
  };

  expect(parsePageSpec({ root: "page", elements }, { kind: "app" }).problem).toBe(
    "element overview is a Tab outside a Tabs.",
  );
});

it("refuses a second Tabs on the page", () => {
  const elements = {
    page: { type: "Page", props: { title: "Jobs" }, children: ["tabs", "other"] },
    ...twoTabs,
    other: { type: "Tabs", props: {}, children: ["history", "notes"] },
    history: { type: "Tab", props: { label: "History" } },
    notes: { type: "Tab", props: { label: "Notes" } },
  };

  expect(parsePageSpec({ root: "page", elements }, { kind: "app" }).problem).toBe(
    "element other is a second Tabs; a page has at most one.",
  );
});

it("refuses a tab whose label has no letter or digit", () => {
  const elements = { ...twoTabs, bookings: { type: "Tab", props: { label: "★" } } };

  expect(parsePageSpec({ root: "tabs", elements }, { kind: "app" }).problem).toBe(
    "element bookings has a label with no letter or digit.",
  );
});

it("refuses two tabs with the same address", () => {
  const elements = { ...twoTabs, bookings: { type: "Tab", props: { label: "OVERVIEW!" } } };

  expect(parsePageSpec({ root: "tabs", elements }, { kind: "app" }).problem).toBe(
    "element tabs has two tabs that open at ?tab=overview; give them different labels.",
  );
});

it("keeps the empty text of a RecordList", () => {
  const list = { type: "RecordList", props: { ...listProps, empty: "No jobs yet." } };

  const parsed = parsePageSpec({ root: "list", elements: { list } }, { kind: "app" });

  expect(parsed.spec?.elements.list).toMatchObject(list);
});

it("refuses an empty string as the empty text of a RecordList", () => {
  const list = { type: "RecordList", props: { ...listProps, empty: "" } };

  expect(parsePageSpec({ root: "list", elements: { list } }, { kind: "app" }).problem).toBe(
    "element list has invalid props at empty.",
  );
});

const twoTabs = {
  tabs: { type: "Tabs", props: {}, children: ["overview", "bookings"] },
  overview: { type: "Tab", props: { label: "Overview" } },
  bookings: { type: "Tab", props: { label: "Bookings", count: true, hideWhenEmpty: true } },
};

const listProps = { recordType: "acme.fleet.Job", columns: ["reference"] };
