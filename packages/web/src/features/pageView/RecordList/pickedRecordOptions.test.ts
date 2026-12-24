import { expect, it } from "vitest";

import { pickedRecordIdsOf, pickedRecordOptions } from "./pickedRecordOptions";

it("reads the records a link field's chips pick, each once", () => {
  const chips = [
    { field: "asset", operator: "isAnyOf" as const, value: ["1", "2"] },
    { field: "asset", operator: "notAnyOf" as const, value: ["2"] },
    { field: "asset", operator: "isEmpty" as const, value: null },
    { field: "office", operator: "isAnyOf" as const, value: ["9"] },
  ];

  expect(pickedRecordIdsOf(chips, "asset")).toEqual(["1", "2"]);
});

it.for([
  {
    state: "a known name",
    title: "Laptop",
    read: undefined,
    options: [{ id: "1", label: "Laptop" }],
  },
  {
    state: "a name still loading",
    title: null,
    read: undefined,
    options: [{ id: "1", label: "Loading…", loading: true }],
  },
  {
    state: "a failed read",
    title: null,
    read: "failed" as const,
    options: [{ id: "1", label: "Couldn't load name" }],
  },
  {
    state: "a record the server does not return",
    title: null,
    read: "answered" as const,
    options: [],
  },
])("offers a picked record with $state", ({ title, read, options }) => {
  expect(
    pickedRecordOptions(
      ["1"],
      () => title,
      () => read,
    ),
  ).toEqual(options);
});
