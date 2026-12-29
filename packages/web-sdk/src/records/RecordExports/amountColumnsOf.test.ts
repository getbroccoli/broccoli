import { expect, it } from "vitest";

import { amountColumnsOf } from "./amountColumnsOf";

it("picks the columns whose every value is an amount", () => {
  const rows = [
    ["Rail to Leeds", "£1,204.50", "20.10", "5001", null],
    ["Printer ink", "-84.00", null, "7502", null],
    ["12.00", "", "4.02", "7400", null],
  ];

  expect([...amountColumnsOf(rows)]).toEqual([1, 2]);
});

it("has no columns without rows", () => {
  expect(amountColumnsOf([]).size).toBe(0);
});
