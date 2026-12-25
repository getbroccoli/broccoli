import { expect, it } from "vitest";

import { matchingOptions } from "./matchingOptions";

const countries = ["Algeria", "Germany", "Nigeria", "Niger"].map((name) => ({ name }));

it.each([
  { search: "ger", names: ["Germany", "Algeria", "Nigeria", "Niger"] },
  { search: "NIGER", names: ["Nigeria", "Niger"] },
  { search: "", names: ["Algeria", "Germany", "Nigeria", "Niger"] },
  { search: "xyz", names: [] },
])("lists names that start with '$search' before those that contain it", ({ search, names }) => {
  expect(matchingOptions(countries, search).map(({ name }) => name)).toEqual(names);
});
