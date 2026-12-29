import { expect, test } from "vitest";

import { reachLine } from "./reachLine";

const reachedBy = [{ profileLabel: "Employee", scopes: ["self"] }];

test("a company category without sharing still lists scoped grants", () => {
  expect(reachLine({ visibility: null, reachedBy })).toBe("Employee: own");
});

test("sharing replaces scoped grants for a new file", () => {
  expect(reachLine({ visibility: "VISIBLE_TO_HR_ONLY", reachedBy })).toBe("Owner only");
});
