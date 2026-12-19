import { expect, it } from "vitest";

import { assetAddress, assetIds, assetLabels, modelName } from "./labels";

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

it("uses a link title when the model value carries one", () => {
  expect(modelName("MacBook Pro 14 · 00071", "00071", { title: "MacBook Pro 14" })).toBe(
    "MacBook Pro 14",
  );
});

it("reads the model name from the asset title when the link is only an id", () => {
  expect(modelName("MacBook Pro 14 · 00071", "00071", "model-1")).toBe("MacBook Pro 14");
  expect(modelName("Untitled", "", null)).toBe("Untitled");
});

it("builds labels in the asked order", () => {
  const rows = [
    { id: "a", title: "Aeron · 00001", valuesJson: { tag: "00001", model: "m1" } },
    { id: "b", title: "MacBook Pro 14 · 00002", valuesJson: { tag: "00002", model: "m2" } },
  ];

  expect(assetLabels(rows, ["b", "a", "gone"], "https://acme.example")).toEqual([
    {
      id: "b",
      tag: "00002",
      model: "MacBook Pro 14",
      address: "https://acme.example/inventory/assets/b",
    },
    {
      id: "a",
      tag: "00001",
      model: "Aeron",
      address: "https://acme.example/inventory/assets/a",
    },
  ]);
});
