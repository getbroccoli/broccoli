import { expect, test } from "vitest";

import { uniqueHeaders } from "./uniqueHeaders";

test("numbers a label an earlier one already has", () => {
  expect(uniqueHeaders(["Manager", "Team", "Manager", "Manager (2)", "Manager"])).toEqual([
    "Manager",
    "Team",
    "Manager (2)",
    "Manager (2) (2)",
    "Manager (3)",
  ]);
});
