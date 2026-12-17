import { expect, it } from "vitest";

import { sql } from "../db";
import { recordConditionSql } from "./index";

it("refuses a money range with bounds in different currencies", () => {
  expect(() =>
    recordConditionSql(
      sql`cost_minor`,
      "money",
      {
        field: "cost",
        from: { minor: "800", currency: "GBP" },
        to: { minor: "950", currency: "EUR" },
      },
      sql`cost_currency`,
    ),
  ).toThrow(Error);
});
