import type { PageActionBinding } from "@getbroccoli/web-sdk/pages";
import { expect, it } from "vitest";

import { rowAddressOf } from "./rowAddressOf";

const OPEN_ITEM: PageActionBinding = {
  action: "navigate",
  params: { page: "/items/:item", params: { item: { $state: "/selected/item" } } },
};

it("addresses the page a pick of the row opens", () => {
  const state = { selected: { item: "I-1" } };

  const address = rowAddressOf(OPEN_ITEM, state, { path: "/selected/item", value: "I 2" });

  expect(address).toBe("/items/I%202");
  expect(state).toEqual({ selected: { item: "I-1" } });
});

it("reads the address's other parts from the page's state", () => {
  const select: PageActionBinding = {
    action: "navigate",
    params: {
      page: "/spaces/:space/:view/:item",
      params: { space: { $state: "/route/space" }, view: "open", item: { $state: "/selected" } },
    },
  };

  const address = rowAddressOf(
    select,
    { route: { space: "S-1" } },
    { path: "/selected", value: "I-2" },
  );

  expect(address).toBe("/spaces/S-1/open/I-2");
});

it.each([
  ["the row has no value to address", OPEN_ITEM, ""],
  ["a pick gives a result", { action: "result", params: { code: "picked" } } as const, "I-2"],
  ["a pick runs nothing", undefined, "I-2"],
])("has no address when %s", (_reason, select, value) => {
  expect(rowAddressOf(select, {}, { path: "/selected/item", value })).toBeNull();
});
