import { expect, it } from "vitest";

import { assetAddress, assetIds, assetLabels } from "./labels";

it("builds the asset page address on the given origin", () => {
  expect(assetAddress("http://localhost:3000", "asset-1")).toBe(
    "http://localhost:3000/inventory/assets/asset-1",
  );
});

it("reads ids from the address in order, once", () => {
  expect(assetIds("c,a,b")).toEqual(["c", "a", "b"]);
  expect(assetIds("a,a")).toEqual(["a"]);
  expect(assetIds("")).toEqual([]);
});

it("builds labels in the asked order", () => {
  const rows = [
    {
      id: "a",
      recordType: "inventory.Asset",
      title: "Aeron · 00001",
      valuesJson: { tag: "00001", model: { title: "Aeron Chair" } },
    },
    {
      id: "b",
      recordType: "inventory.Asset",
      title: "Other · 00002",
      valuesJson: { tag: "00002", model: "m2" },
    },
  ];

  expect(assetLabels(rows, ["b", "a", "gone"], "https://acme.example")).toEqual([
    {
      id: "b",
      tag: "00002",
      model: "Other",
      address: "https://acme.example/inventory/assets/b",
    },
    {
      id: "a",
      tag: "00001",
      model: "Aeron Chair",
      address: "https://acme.example/inventory/assets/a",
    },
  ]);
});
