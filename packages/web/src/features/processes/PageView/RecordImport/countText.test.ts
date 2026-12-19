import { expect, it } from "vitest";

import { countText } from "./countText";

it("says one record, row and column in the singular", () => {
  expect(countText(1, "records.import.create", { label: "item", labelPlural: "items" })).toBe(
    "Create 1 item",
  );
  expect(countText(1, "records.import.created", { label: "item", labelPlural: "items" })).toBe(
    "1 item created",
  );
  expect(countText(1, "records.import.review.count")).toBe("1 row");
  expect(countText(1, "records.import.fileLine", { name: "items.csv" })).toBe("items.csv · 1 row");
  expect(countText(1, "records.import.columns.count", { imported: "1" })).toBe(
    "1 column · 1 imported",
  );
});

it("says other counts in the plural", () => {
  expect(countText(28, "records.import.create", { label: "item", labelPlural: "items" })).toBe(
    "Create 28 items",
  );
  expect(countText(0, "records.import.review.count")).toBe("0 rows");
  expect(countText(2, "records.import.fileSheetLine", { name: "a.xlsx", sheet: "Items" })).toBe(
    "a.xlsx · sheet Items · 2 rows",
  );
});
