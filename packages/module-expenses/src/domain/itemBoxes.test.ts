import { expect, it } from "vitest";

import { lineBoxesOf, itemBoxesOf } from "./itemBoxes";

const FIRST: Box = [0.1, 0.2, 0.8, 0.03];
const SECOND: Box = [0.1, 0.25, 0.8, 0.03];

it("keeps each item's box with the line the item made", () => {
  const lines = [
    { ...line("Tea", 300n), item: 0 },
    { ...line("Cake", 450n), item: 2 },
  ];

  expect(
    itemBoxesOf([highlight(2, SECOND), highlight(1, FIRST), highlight(0, FIRST)], lines, "GBP"),
  ).toEqual([
    { field: "item", description: "Tea", minor: "300", currency: "GBP", page: 0, box: FIRST },
    { field: "item", description: "Cake", minor: "450", currency: "GBP", page: 0, box: SECOND },
  ]);
});

it("keeps no item's box when one line holds the whole total", () => {
  expect(itemBoxesOf([highlight(0, FIRST)], [line(null, 750n)], "GBP")).toEqual([]);
});

it("gives equal lines their boxes in order", () => {
  const boxes = boxesOf([line("Tea", 300n), line("Tea", 300n, 2)]);

  const shown = lineBoxesOf(
    boxes,
    [line("Tea", 300n), line("Cake", 450n, 2), line("Tea", 300n, 3)],
    "GBP",
  );

  expect(shown).toEqual([
    { field: "item", line: 1, page: 0, box: FIRST },
    { field: "item", line: 3, page: 0, box: SECOND },
  ]);
});

it.for([
  { change: "description", changed: { description: "Green tea" } },
  { change: "amount", changed: { amountMinor: 310n } },
  { change: "currency", changed: { originalMinor: 300n, originalCurrency: "EUR" } },
])("gives a line with another $change no box", ({ changed }) => {
  const boxes = boxesOf([line("Tea", 300n)]);

  expect(lineBoxesOf(boxes, [{ ...line("Tea", 300n), ...changed }], "GBP")).toEqual([]);
});

it("keeps a foreign line's box when another rate changes what it comes to", () => {
  const read = { ...line("Tea", 259n), originalMinor: 300n, originalCurrency: "EUR" };

  const shown = lineBoxesOf(boxesOf([read]), [{ ...read, amountMinor: 270n }], "GBP");

  expect(shown).toEqual([{ field: "item", line: 1, page: 0, box: FIRST }]);
});

type Box = [number, number, number, number];

function line(description: string | null, amountMinor: bigint, position = 1) {
  return { position, description, amountMinor, originalMinor: null, originalCurrency: null };
}

function highlight(item: number, box: Box) {
  return { item, page: 0, box };
}

/** What a reading keeps of one or two items that became `lines`. */
function boxesOf(lines: Parameters<typeof lineBoxesOf>[1]) {
  return itemBoxesOf(
    [highlight(0, FIRST), highlight(1, SECOND)],
    lines.map((each, item) => ({ ...each, item })),
    "GBP",
  );
}
