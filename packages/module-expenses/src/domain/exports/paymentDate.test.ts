import { parseCalendarDate } from "@getbroccoli/sdk/dates";
import { expect, test } from "vitest";

import { pastDateProblems, processingDayProblems } from "./paymentDate";

const FRIDAY = parseCalendarDate("2026-12-18")!;

test("takes today and refuses yesterday as a payment date", () => {
  expect(pastDateProblems(FRIDAY, FRIDAY)).toEqual([]);
  expect(pastDateProblems(parseCalendarDate("2026-12-17")!, FRIDAY)).toMatchObject([
    { blocks: true },
  ]);
});

test.for(["2026-12-18", "2026-12-19", "2026-12-20"])("refuses Bacs processing on %s", (day) => {
  expect(processingDayProblems(parseCalendarDate(day)!, FRIDAY)).toEqual([
    { message: "Bacs needs a processing day after today, from Monday to Friday.", blocks: true },
  ]);
});

test("takes the next Monday as a Bacs processing day", () => {
  expect(processingDayProblems(parseCalendarDate("2026-12-21")!, FRIDAY)).toEqual([]);
});
