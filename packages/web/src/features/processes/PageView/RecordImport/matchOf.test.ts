import { expect, it } from "vitest";

import { matchOf } from "./matchOf";

const file = { mapping: { reference: 0 }, mappedBy: "MAPPED_BY_AI" as const };

it("says who suggested the field a column kept", () => {
  expect(matchOf(file, "reference", 0)).toBe("records.import.columns.byAi");
  expect(matchOf({ ...file, mappedBy: "MAPPED_BY_HEADER_NAMES" }, "reference", 0)).toBe(
    "records.import.columns.byName",
  );
});

it("calls a changed or cleared suggestion the person's choice", () => {
  expect(matchOf(file, null, 0)).toBe("records.import.columns.chosen");
  expect(matchOf(file, "reference", 1)).toBe("records.import.columns.chosen");
});

it("says nothing matched a column nobody gave a field", () => {
  expect(matchOf(file, null, 1)).toBe("records.import.columns.none");
});
