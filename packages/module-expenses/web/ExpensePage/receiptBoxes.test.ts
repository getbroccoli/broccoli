import { expect, it } from "vitest";

import { type LineValues, NEW_LINE, newValues } from "./expenseValues";
import { boxNameOf, lineBoxNames, strongBox } from "./receiptBoxes";

const TEA = line("Tea", "3.00");
const CAKE = line("Cake", "4.50");

it("names an item's box after the line it became and another box after its field", () => {
  expect([
    boxNameOf({ field: "TOTAL", line: null }),
    boxNameOf({ field: "ITEM", line: 2 }),
  ]).toEqual(["TOTAL", "ITEM:2"]);
});

it("moves each line's box with it when a line above is removed", () => {
  expect(lineBoxNames(valuesWith(TEA, CAKE), valuesWith(CAKE))).toEqual(["ITEM:2"]);
});

it("gives equal lines their own boxes", () => {
  expect(lineBoxNames(valuesWith(TEA, TEA), valuesWith(TEA, TEA))).toEqual(["ITEM:1", "ITEM:2"]);
});

it("keeps a line's box after a change of category or VAT", () => {
  const recoded = { ...TEA, categoryId: "travel", vatRate: "STANDARD_20" as const };

  expect(lineBoxNames(valuesWith(TEA), valuesWith(recoded))).toEqual(["ITEM:1"]);
});

it.for([
  { change: "description", changed: line("Green tea", "3.00") },
  { change: "amount", changed: line("Tea", "3.10") },
])("gives a line with another $change no box", ({ changed }) => {
  expect(lineBoxNames(valuesWith(TEA, CAKE), valuesWith(changed, CAKE))).toEqual([null, "ITEM:2"]);
});

it("gives no line a box in another currency", () => {
  const inEuros = {
    ...valuesWith(TEA),
    foreign: { currency: "EUR", source: "ECB_DAILY" as const, rate: "", charged: "" },
  };

  expect(lineBoxNames(valuesWith(TEA), inEuros)).toEqual([null]);
});

it("makes the focused line's box stand out, or the total's when the line has none", () => {
  const drawn = ["TOTAL", "ITEM:1"] as const;

  expect([strongBox("ITEM:1", drawn), strongBox("ITEM:2", drawn)]).toEqual(["ITEM:1", "TOTAL"]);
});

function line(description: string, amount: string): LineValues {
  return { ...NEW_LINE, description, amount };
}

function valuesWith(...lines: LineValues[]) {
  return { ...newValues("2026-12-10"), lines };
}
