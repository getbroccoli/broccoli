import { expect, it } from "vitest";

import { DEPARTMENT_PALETTE, departmentColours } from "./departmentColour";

it("assigns palette colours in name order regardless of input order", () => {
  const colours = departmentColours([
    { id: "z", name: "Zebra" },
    { id: "a", name: "apple" },
    { id: "m", name: "Mango" },
  ]);

  expect(colours.get("a")).toBe(DEPARTMENT_PALETTE[0]);
  expect(colours.get("m")).toBe(DEPARTMENT_PALETTE[1]);
  expect(colours.get("z")).toBe(DEPARTMENT_PALETTE[2]);
});

it("keeps the same department's colour when the input order changes", () => {
  const first = departmentColours([
    { id: "a", name: "Alpha" },
    { id: "b", name: "Beta" },
    { id: "c", name: "Gamma" },
  ]);
  const second = departmentColours([
    { id: "c", name: "Gamma" },
    { id: "a", name: "Alpha" },
    { id: "b", name: "Beta" },
  ]);

  expect(second.get("a")).toBe(first.get("a"));
  expect(second.get("b")).toBe(first.get("b"));
  expect(second.get("c")).toBe(first.get("c"));
});

it("wraps around after the palette length", () => {
  const departments = Array.from({ length: DEPARTMENT_PALETTE.length + 1 }, (_, index) => ({
    id: `department-${index}`,
    name: `Department ${String(index).padStart(2, "0")}`,
  }));

  const colours = departmentColours(departments);

  expect(colours.get("department-0")).toBe(DEPARTMENT_PALETTE[0]);
  expect(colours.get(`department-${DEPARTMENT_PALETTE.length}`)).toBe(DEPARTMENT_PALETTE[0]);
});
