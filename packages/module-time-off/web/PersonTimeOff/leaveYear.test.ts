import { expect, it } from "vitest";

import { leaveYearAfter, leaveYearLabel } from "./leaveYear";

it.each([
  [
    { start: "2026-01-01", end: "2026-12-31" },
    { start: "2027-01-01", end: "2027-12-31" },
  ],
  [
    { start: "2026-07-13", end: "2027-03-31" },
    { start: "2027-04-01", end: "2028-03-31" },
  ],
])("finds the whole leave year after %j", (current, expected) => {
  expect(leaveYearAfter(current)).toEqual(expected);
});

it("names a calendar year by its number and any other by its dates", () => {
  expect(leaveYearLabel({ start: "2026-01-01", end: "2026-12-31" })).toBe("2026");
  expect(leaveYearLabel({ start: "2026-04-01", end: "2027-03-31" })).toBe(
    "1 Apr 2026 – 31 Mar 2027",
  );
});
