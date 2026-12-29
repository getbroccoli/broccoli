import { expect, it } from "vitest";

import { statusChangeRefusal } from "./assetStatus";

it.each([
  ["IN_STOCK", "IN_REPAIR"],
  ["IN_STOCK", "LOST"],
  ["IN_STOCK", "RETIRED"],
  ["IN_REPAIR", "IN_STOCK"],
  ["LOST", "IN_STOCK"],
  ["RETIRED", "IN_STOCK"],
] as const)("lets an asset go from %s to %s", (from, to) => {
  expect(statusChangeRefusal(from, to)).toBeNull();
});

it("refuses to set Assigned, which only handing out does", () => {
  expect(statusChangeRefusal("IN_STOCK", "ASSIGNED")).toBe(
    "An asset becomes Assigned when it is handed out.",
  );
});

it("refuses to set Reserved, which only handing out from a later day does", () => {
  expect(statusChangeRefusal("IN_STOCK", "RESERVED")).toBe(
    "An asset becomes Reserved when it is handed out from a later day.",
  );
});

it("refuses to change a reserved asset's status", () => {
  expect(statusChangeRefusal("RESERVED", "IN_STOCK")).toBe(
    "This asset is reserved: cancel the reservation before you change its status.",
  );
});

it("refuses to change an assigned asset's status", () => {
  expect(statusChangeRefusal("ASSIGNED", "IN_REPAIR")).toBe(
    "This asset is assigned: take it back before you change its status.",
  );
});

it.each([
  ["IN_REPAIR", "LOST"],
  ["LOST", "RETIRED"],
  ["RETIRED", "IN_REPAIR"],
] as const)("refuses %s to %s, which goes through In stock", (from, to) => {
  expect(statusChangeRefusal(from, to)).toBe("Put the asset back in stock first.");
});

it("refuses a status the asset already has", () => {
  expect(statusChangeRefusal("LOST", "LOST")).toBe("The asset already has this status.");
});
