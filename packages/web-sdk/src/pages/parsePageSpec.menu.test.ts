import { expect, it } from "vitest";

import { parsePageSpec } from "./index";

it("accepts a Note and a Menu that opens a Set status sub-menu", () => {
  const elements = {
    page: {
      type: "Page",
      props: { title: "Item" },
      slots: { actions: ["menu"] },
      children: ["note"],
    },
    note: { type: "Note", props: { text: "The date shows in red once it has passed." } },
    menu: { type: "Menu", props: { label: "Item actions" }, children: ["setStatus"] },
    setStatus: { type: "Menu", props: { label: "Set status", icon: "Cube" }, children: ["done"] },
    done: { type: "Button", props: { label: "Done", icon: "Check" } },
  };

  expect(parsePageSpec({ root: "page", elements }, { kind: "app" }).problem).toBeNull();
});

it("takes only Buttons in a list's own menu", () => {
  const listWith = (item: string) => ({
    page: { type: "Page", props: { title: "Items" }, children: ["items"] },
    items: {
      type: "RecordList",
      props: { recordType: "example.Item", columns: ["title"] },
      slots: { menu: [item] },
    },
    setUp: { type: "Button", props: { label: "Set up" } },
    more: { type: "Menu", props: {}, children: ["setUp"] },
  });
  const problemWith = (item: string) =>
    parsePageSpec({ root: "page", elements: listWith(item) }, { kind: "app" }).problem;

  expect(problemWith("setUp")).toBeNull();
  expect(problemWith("more")).toBe(
    "element items puts more in slot menu, which takes only Button.",
  );
});

it("accepts two sub-menus in one menu", () => {
  const elements = {
    page: { type: "Page", props: { title: "Item" }, slots: { actions: ["menu"] } },
    menu: { type: "Menu", props: { label: "Item actions" }, children: ["setStatus", "setOwner"] },
    setStatus: { type: "Menu", props: { label: "Set status" }, children: ["done"] },
    setOwner: { type: "Menu", props: { label: "Set owner" }, children: ["me"] },
    done: { type: "Button", props: { label: "Done" } },
    me: { type: "Button", props: { label: "Me" } },
  };

  expect(parsePageSpec({ root: "page", elements }, { kind: "app" }).problem).toBeNull();
});

it("refuses a button icon that is not a Phosphor name", () => {
  const elements = {
    page: { type: "Page", props: { title: "Item" }, slots: { actions: ["menu"] } },
    menu: { type: "Menu", props: {}, children: ["done"] },
    done: { type: "Button", props: { label: "Done", icon: "check" } },
  };

  expect(parsePageSpec({ root: "page", elements }, { kind: "app" }).problem).toBe(
    "element done has invalid props at icon.",
  );
});

it("refuses a sub-menu without a label", () => {
  const elements = {
    page: { type: "Page", props: { title: "Item" }, slots: { actions: ["menu"] } },
    menu: { type: "Menu", props: {}, children: ["setStatus"] },
    setStatus: { type: "Menu", props: {}, children: ["done"] },
    done: { type: "Button", props: { label: "Done" } },
  };

  expect(parsePageSpec({ root: "page", elements }, { kind: "app" }).problem).toBe(
    "element setStatus is a sub-menu, which needs a label.",
  );
});

it("refuses a Menu nested inside a sub-menu", () => {
  const elements = {
    page: { type: "Page", props: { title: "Item" }, slots: { actions: ["menu"] } },
    menu: { type: "Menu", props: {}, children: ["setStatus"] },
    setStatus: { type: "Menu", props: { label: "Set status" }, children: ["deeper"] },
    deeper: { type: "Menu", props: { label: "More" }, children: ["done"] },
    done: { type: "Button", props: { label: "Done" } },
  };

  expect(parsePageSpec({ root: "page", elements }, { kind: "app" }).problem).toBe(
    "element setStatus puts deeper among its children, which take only Button.",
  );
});

it("accepts a RecordColour beside the buttons of a menu", () => {
  const elements = {
    page: { type: "Page", props: { title: "Job" }, slots: { actions: ["menu"] } },
    menu: { type: "Menu", props: {}, children: ["setColour", "done"] },
    setColour: { ...setColour, props: { ...setColour.props, icon: "Palette" } },
    done: { type: "Button", props: { label: "Done" } },
  };

  expect(parsePageSpec({ root: "page", elements }, { kind: "app" }).problem).toBeNull();
});

it("refuses a RecordColour inside a sub-menu", () => {
  const elements = {
    page: { type: "Page", props: { title: "Job" }, slots: { actions: ["menu"] } },
    menu: { type: "Menu", props: {}, children: ["more"] },
    more: { type: "Menu", props: { label: "More" }, children: ["setColour"] },
    setColour,
  };

  expect(parsePageSpec({ root: "page", elements }, { kind: "app" }).problem).toBe(
    "element more puts setColour among its children, which take only Button.",
  );
});

it("refuses a RecordColour among a page's children", () => {
  const elements = {
    page: { type: "Page", props: { title: "Job" }, children: ["setColour"] },
    setColour,
  };

  expect(parsePageSpec({ root: "page", elements }, { kind: "app" }).problem).toBe(
    "element page puts setColour among its children, which do not take RecordColour.",
  );
});

it("refuses a RecordColour in a page's side slot", () => {
  const elements = {
    page: { type: "Page", props: { title: "Job" }, slots: { side: ["setColour"] } },
    setColour,
  };

  expect(parsePageSpec({ root: "page", elements }, { kind: "app" }).problem).toBe(
    "element page puts setColour in slot side, which does not take RecordColour.",
  );
});

it("refuses a RecordColour as the whole page", () => {
  expect(
    parsePageSpec({ root: "setColour", elements: { setColour } }, { kind: "app" }).problem,
  ).toBe("element setColour is a RecordColour, which belongs in a Menu.");
});

const setColour = {
  type: "RecordColour",
  props: { recordType: "acme.fleet.Job", recordId: { $state: "/route/job/id" } },
};
