import { describe, expect, it } from "vitest";

import { addressOf, renamedAddress, tooManyListedReason, withResult } from "./addressOf";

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

  it("joins a list of ids, each encoded, with commas", () => {
    expect(addressOf("/items/selected/:items", { items: ["a", "b c", "d/e"] })).toBe(
      "/items/selected/a,b%20c,d%2Fe",
    );
  });

  it.each([[[]], [["a", ""]], [["a", "b,c"]], [["a", 1]]])(
    "moves nowhere with an unusable list of ids: %o",
    (items) => {
      expect(addressOf("/items/selected/:items", { items })).toBeNull();
    },
  );

  it("moves nowhere with more ids than a page lists", () => {
    const items = Array.from({ length: 101 }, (_, index) => `id-${index}`);

    expect(addressOf("/items/selected/:items", { items })).toBeNull();
    expect(addressOf("/items/selected/:items", { items: items.slice(1) })).not.toBeNull();
  });
});

describe("tooManyListedReason", () => {
  it("refuses a list of more records than a page takes", () => {
    const items = Array.from({ length: 101 }, (_, index) => `id-${index}`);

    expect(tooManyListedReason({ items })).toBe("Select at most 100 rows to open them on a page.");
  });

  it.each([
    [{ items: Array.from({ length: 100 }, (_, index) => `id-${index}`) }],
    [{ item: "a" }],
    [undefined],
  ])("refuses nothing else: %#", (params) => {
    expect(tooManyListedReason(params)).toBeNull();
  });
});

describe("renamedAddress", () => {
  it("replaces a segment that decodes to the old value", () => {
    expect(renamedAddress("/projects/Mobile%20app", "Mobile app", "Mobile app 2")).toBe(
      "/projects/Mobile%20app%202",
    );
  });

  it.each([
    ["a/b", "/projects/a%2Fb"],
    ["50%", "/projects/50%25"],
  ])("encodes the new value %s", (to, address) => {
    expect(renamedAddress("/projects/Mobile%20app", "Mobile app", to)).toBe(address);
  });

  it("moves nowhere for a number, which another field could share with the address", () => {
    expect(renamedAddress("/items/12", 12, 13)).toBeNull();
  });

  it("moves nowhere when no segment reads the old value", () => {
    expect(renamedAddress("/projects/Other", "Mobile app", "Mobile app 2")).toBeNull();
  });

  it("moves nowhere when the value is unchanged", () => {
    expect(renamedAddress("/projects/Mobile%20app", "Mobile app", "Mobile app")).toBeNull();
  });

  it.each(["", ".", "..", null, { id: "1" }])(
    "moves nowhere with an unusable new value: %o",
    (to) => {
      expect(renamedAddress("/projects/Mobile%20app", "Mobile app", to)).toBeNull();
    },
  );

  it.each([null, undefined, ""])("moves nowhere without an old value: %o", (from) => {
    expect(renamedAddress(`/projects/${from}`, from, "Mobile app")).toBeNull();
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
