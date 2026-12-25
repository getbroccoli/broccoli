import { expect, test } from "vitest";

import { leftOutReason } from "./bulkChange";

const MINE = { manageable: true, heldByCaller: false };

test.each([
  ["handOut", "IN_STOCK", null],
  ["handOut", "ASSIGNED", "ASSIGNED"],
  ["handOut", "RESERVED", "RESERVED"],
  ["handOut", "RETIRED", "RETIRED"],
  ["takeBack", "ASSIGNED", null],
  ["takeBack", "IN_STOCK", "IN_STOCK"],
  ["takeBack", "RESERVED", "RESERVED"],
  ["setLocation", "IN_REPAIR", null],
  ["setLocation", "RESERVED", null],
  ["setLocation", "ASSIGNED", "ASSIGNED"],
] as const)("%s of an asset that is %s: left out for %s", (change, status, reason) => {
  expect(leftOutReason(change, { status, ...MINE })).toBe(reason);
});

test("leaves out an asset out of reach without telling its status", () => {
  const asset = { status: "RETIRED", manageable: false, heldByCaller: false } as const;

  expect(leftOutReason("handOut", asset)).toBe("OUT_OF_REACH");
});

test("leaves out what the caller holds from taking back", () => {
  const asset = { status: "ASSIGNED", manageable: true, heldByCaller: true } as const;

  expect(leftOutReason("takeBack", asset)).toBe("HELD_BY_YOU");
});

test("leaves out an asset already at the location being set", () => {
  const asset = { status: "IN_STOCK", ...MINE, alreadyThere: true } as const;

  expect(leftOutReason("setLocation", asset)).toBe("ALREADY_THERE");
});
