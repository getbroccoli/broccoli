import { expect, it } from "vitest";

import { changedFieldsOf } from "./changedFieldsOf";

it("returns no fields when nothing changed", () => {
  expect(
    changedFieldsOf({ points: 3, members: ["Ben", "Sam"] }, { points: 3, members: ["Ben", "Sam"] }),
  ).toEqual([]);
});

it("returns the one changed field", () => {
  expect(changedFieldsOf({ points: 3, status: "active" }, { points: 4, status: "active" })).toEqual(
    ["points"],
  );
});

it("a people list in another order counts as changed", () => {
  expect(changedFieldsOf({ members: ["Ben", "Sam"] }, { members: ["Sam", "Ben"] })).toEqual([
    "members",
  ]);
});

it("null against empty text counts as changed", () => {
  expect(changedFieldsOf({ notes: null }, { notes: "" })).toEqual(["notes"]);
});
