import { expect, it } from "vitest";

import {
  startingBalanceChange,
  startingBalanceDates,
  type StartingBalanceDraft,
} from "./startingBalance";

const TYPE = {
  periodStart: "2026-01-01",
  periodEnd: "2026-12-31",
  carryOverExpiry: { days: 3.5, date: "2026-03-31" },
  nextCarryOver: { days: null, maxDays: 5, expiresOn: "2027-03-31" },
};

it("starts this leave year's days left from today and its extra days with their last day", () => {
  expect(startingBalanceDates(TYPE, "CURRENT_LEAVE_YEAR", "2026-03-10")).toEqual({
    period: { start: "2026-01-01", end: "2026-12-31" },
    useBy: "2026-03-31",
    asOf: "2026-03-10",
    lastAsOf: "2026-03-10",
  });
});

it("counts from the leave year's first day before it starts", () => {
  expect(startingBalanceDates(TYPE, "CURRENT_LEAVE_YEAR", "2025-12-10")).toMatchObject({
    asOf: "2026-01-01",
    lastAsOf: "2026-01-01",
  });
});

it("fixes the next leave year's days left to its first day", () => {
  expect(startingBalanceDates(TYPE, "NEXT_LEAVE_YEAR", "2026-12-20")).toEqual({
    period: { start: "2027-01-01", end: "2027-12-31" },
    useBy: "2027-03-31",
    asOf: "2027-01-01",
    lastAsOf: "2027-01-01",
  });
});

it("asks for extra days with their last day, or none", () => {
  expect(startingBalanceChange("a1", draft({ useBy: "2027-03-31" }))).toEqual({
    kind: "EXTRA_DAYS",
    input: { allowanceId: "a1", leaveYear: "NEXT_LEAVE_YEAR", days: 5.5, useBy: "2027-03-31" },
  });
  expect(startingBalanceChange("a1", draft({}))).toMatchObject({ input: { useBy: null } });
});

it("takes a negative number only for all the days left", () => {
  expect(startingBalanceChange("a1", draft({ days: "-2" }))).toBeNull();
  expect(startingBalanceChange("a1", draft({ kind: "ALL_LEFT", days: "-2" }))).toEqual({
    kind: "ALL_LEFT",
    input: { allowanceId: "a1", daysLeft: -2, asOf: "2027-01-01" },
  });
});

it.each(["", "five", "5.555", "367"])("asks for nothing while the days are %j", (days) => {
  expect(startingBalanceChange("a1", draft({ days }))).toBeNull();
});

function draft(part: Partial<StartingBalanceDraft>): StartingBalanceDraft {
  return {
    kind: "EXTRA_DAYS",
    leaveYear: "NEXT_LEAVE_YEAR",
    days: "5.5",
    useBy: "",
    asOf: "2027-01-01",
    ...part,
  };
}
