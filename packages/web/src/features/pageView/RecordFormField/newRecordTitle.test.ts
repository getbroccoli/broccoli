import { expect, it } from "vitest";

import { newRecordTitle } from "./newRecordTitle";

it("offers the typed name when no record has it", () => {
  expect(newRecordTitle("Old monitor ", [{ title: "Monitor" }])).toBe("Old monitor");
});

it.for(["Monitor", "monitor"])(
  "offers nothing for %s when a record is called Monitor",
  (search) => {
    expect(newRecordTitle(search, [{ title: "Monitor" }])).toBeNull();
  },
);

it("offers nothing before a name is typed", () => {
  expect(newRecordTitle("  ", [])).toBeNull();
});
