import { describe, expect, it } from "vitest";

import { listViewDragOrder, listViewDragShifts } from "./listViewDragLayout";

/** Three own tabs side by side: a at 0–100, b at 100–160, c at 160–240. */
const BOXES = [
  { id: "a", left: 0, width: 100 },
  { id: "b", left: 100, width: 60 },
  { id: "c", left: 160, width: 80 },
];

describe("listViewDragOrder", () => {
  it("keeps the order while the pointer has not passed a neighbour's middle", () => {
    expect(listViewDragOrder(["a", "b", "c"], BOXES, "a", 129)).toEqual(["a", "b", "c"]);
  });

  it("puts the view after a neighbour whose middle the pointer passed", () => {
    expect(listViewDragOrder(["a", "b", "c"], BOXES, "a", 131)).toEqual(["b", "a", "c"]);
  });

  it("puts the view first when the pointer is left of every tab", () => {
    expect(listViewDragOrder(["a", "b", "c"], BOXES, "c", -50)).toEqual(["c", "a", "b"]);
  });

  it("keeps the views without a tab after the ones with a tab", () => {
    expect(listViewDragOrder(["a", "b", "c", "hidden"], BOXES, "a", 500)).toEqual([
      "b",
      "c",
      "a",
      "hidden",
    ]);
  });
});

describe("listViewDragShifts", () => {
  it("moves nothing in the order the tabs already have", () => {
    expect([...listViewDragShifts(BOXES, ["a", "b", "c"]).values()]).toEqual([0, 0, 0]);
  });

  it("closes the gap a moved tab leaves by that tab's own width", () => {
    expect([...listViewDragShifts(BOXES, ["b", "c", "a"])]).toEqual([
      ["b", -100],
      ["c", -100],
      ["a", 140],
    ]);
  });
});
