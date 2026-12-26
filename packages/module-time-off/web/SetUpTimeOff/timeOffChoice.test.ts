import { afterEach, expect, it, vi } from "vitest";

import { readTimeOffSetup } from "./timeOffChoice";

afterEach(() => vi.unstubAllGlobals());

it("keeps the calendars picked before calendars had codes", () => {
  storeInTab({
    nation: "SCOTLAND",
    picked: { Leeds: "ENGLAND_AND_WALES", Derry: "NORTHERN_IRELAND" },
    timeOff: null,
  });

  expect(readTimeOffSetup()).toEqual({
    calendar: "GB-SCT",
    picked: { Leeds: "GB-ENG", Derry: "GB-NIR" },
    timeOff: null,
  });
});

it("reads the page as it was left", () => {
  const state = { calendar: "DE-BE", picked: { Munich: "DE-BY" } };
  storeInTab(state);

  expect(readTimeOffSetup()).toEqual(state);
});

function storeInTab(state: object) {
  vi.stubGlobal("sessionStorage", { getItem: () => JSON.stringify(state) });
}
