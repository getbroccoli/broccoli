import { afterEach, beforeEach, expect, it, vi } from "vitest";

import { partsText, periodText } from "./perDiemText";

beforeEach(() => {
  vi.useFakeTimers({ now: new Date("2026-12-24T12:00:00Z") });
});

afterEach(() => {
  vi.useRealTimers();
});

it("shows a day trip's period on one day with the time away", () => {
  expect(periodText("2026-12-21T07:30", "2026-12-21T21:15")).toBe(
    "Mon 21 Dec, 07:30 – 21:15 · 13 h 45 min",
  );
});

it("shows a period past midnight with both days", () => {
  expect(periodText("2026-12-31T06:10", "2027-01-01T06:10")).toBe(
    "Thu 31 Dec 06:10 – 1 Jan 2027 06:10 · 24 hours",
  );
});

it("shows a UK period as its hour rate plus the late supplement", () => {
  expect(
    partsText([
      { rule: "UK_TEN_HOURS", meal: null, amount: { minor: "1000", currency: "GBP" } },
      { rule: "UK_LATE_SUPPLEMENT", meal: null, amount: { minor: "1000", currency: "GBP" } },
    ]),
  ).toBe("10 hours or more £10.00 + still away after 8pm £10.00");
});

it("shows a period abroad as its rate less each meal provided", () => {
  expect(
    partsText([
      { rule: "ABROAD_FULL_DAY", meal: null, amount: { minor: "11700", currency: "EUR" } },
      {
        rule: "ABROAD_MEAL_PROVIDED",
        meal: "BREAKFAST",
        amount: { minor: "-2340", currency: "EUR" },
      },
    ]),
  ).toBe("24 hours €117.00 − breakfast €23.40");
});
