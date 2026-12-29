import { expect, it } from "vitest";

import { plainListMenuShows } from "./plainListMenu";

const exports = { canImport: false };
const imports = { canImport: true };

it.each([
  { name: "a list with rows to export", type: exports, empty: false, shows: true },
  { name: "an empty list that only exports", type: exports, empty: true, shows: false },
  { name: "an empty list that imports", type: imports, empty: true, shows: true },
  { name: "a list of an unknown type", type: undefined, empty: false, shows: false },
])("shows the menu of $name: $shows", ({ type, empty, shows }) => {
  expect(plainListMenuShows(type, false, empty)).toBe(shows);
});

it("hides the menu of a list the viewer was refused", () => {
  expect(plainListMenuShows(exports, true, false)).toBe(false);
});
