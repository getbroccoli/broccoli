import { describe, expect, it } from "vitest";

import { addressOf, withResult } from "./addressOf";

describe("addressOf", () => {
  it("keeps a page without params as it is", () => {
    expect(addressOf("/assets/new")).toBe("/assets/new");
  });

  it.each([
    ["Truck-12", "/assets/Truck-12"],
    ["Van 2", "/assets/Van%202"],
    ["a/b", "/assets/a%2Fb"],
    ["50%", "/assets/50%25"],
    ["?#", "/assets/%3F%23"],
  ])("encodes the param %s", (asset, address) => {
    expect(addressOf("/assets/:asset", { asset })).toBe(address);
  });

  it.each([
    {},
    { asset: "" },
    { asset: null },
    { asset: { id: "1" } },
    { asset: "." },
    { asset: ".." },
  ])("moves nowhere without a usable param: %o", (params) => {
    expect(addressOf("/assets/:asset", params)).toBeNull();
  });
});

describe("withResult", () => {
  it("reads $result from the action's result and keeps other values", () => {
    expect(withResult({ asset: { $result: "name" }, other: "x" }, { name: "Truck-14" })).toEqual({
      asset: "Truck-14",
      other: "x",
    });
  });

  it("reads nothing from a missing result", () => {
    expect(withResult({ asset: { $result: "name" } }, null)).toEqual({ asset: undefined });
  });
});
