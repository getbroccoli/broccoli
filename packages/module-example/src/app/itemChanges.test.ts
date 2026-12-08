import { expect, it } from "vitest";

import { membersChanges } from "./itemChanges";

const names = new Map([
  ["bo", "Bo Lane"],
  ["cy", "Cy Park"],
  ["dee", "Dee Moss"],
]);

it("lists each added person in the new list's order", () => {
  expect(membersChanges([], ["cy", "bo"], names)).toEqual([
    { field: "members", oldValue: null, newValue: "cy", newLabel: "Cy Park" },
    { field: "members", oldValue: null, newValue: "bo", newLabel: "Bo Lane" },
  ]);
});

it("lists removed people before added ones", () => {
  expect(membersChanges(["bo", "cy"], ["cy", "dee"], names)).toEqual([
    { field: "members", oldValue: "bo", oldLabel: "Bo Lane", newValue: null },
    { field: "members", oldValue: null, newValue: "dee", newLabel: "Dee Moss" },
  ]);
});

it("gives no change for the same people in another order", () => {
  expect(membersChanges(["bo", "cy"], ["cy", "bo"], names)).toEqual([]);
});
