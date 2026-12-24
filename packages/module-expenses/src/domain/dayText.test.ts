import { parseCalendarDate } from "@getbroccoli/sdk/dates";
import { expect, it } from "vitest";

import { dayText } from "./dayText";

it("names the year only for a day of another year", () => {
  const today = parseCalendarDate("2027-01-04")!;

  expect(dayText(parseCalendarDate("2027-01-03")!, today)).toBe("Sun 3 Jan");
  expect(dayText(parseCalendarDate("2026-12-16")!, today)).toBe("16 Dec 2026");
});
