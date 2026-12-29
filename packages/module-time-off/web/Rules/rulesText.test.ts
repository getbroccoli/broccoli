import { expect, it } from "vitest";

import { annualLeaveSummary, plannedLine, ruleLine } from "./rulesText";

it("summarises annual leave with public holidays on top", () => {
  expect(annualLeaveSummary(policy)).toBe("20 days + public holidays");
});

it("summarises annual leave with public holidays included", () => {
  expect(
    annualLeaveSummary({
      ...policy,
      bankHolidays: "BANK_HOLIDAYS_INCLUDED_IN_ALLOWANCE",
      yearlyEntitlement: { days: 28, daysPerWeek: 5 },
    }),
  ).toBe("28 days incl. public holidays");
});

it("summarises unlimited annual leave", () => {
  expect(annualLeaveSummary(unlimited)).toBe("Unlimited");
});

it("summarises annual leave that does not count", () => {
  expect(annualLeaveSummary(recorded)).toBe("Doesn't count");
});

it("shows not offered when annual leave has no current version", () => {
  expect(annualLeaveSummary(null)).toBe("Not offered");
});

it("describes a balance with public holidays on top and a fixed leave year", () => {
  expect(ruleLine(policy)).toBe(
    "From a balance · 20 days a year, public holidays on top · Leave year from 1 January",
  );
});

it("describes a balance with public holidays included", () => {
  expect(
    ruleLine({
      ...policy,
      bankHolidays: "BANK_HOLIDAYS_INCLUDED_IN_ALLOWANCE",
      yearlyEntitlement: { days: 28, daysPerWeek: 5 },
    }),
  ).toBe("From a balance · 28 days a year, public holidays included · Leave year from 1 January");
});

it("describes a leave year from the person's start date", () => {
  expect(
    ruleLine({
      ...policy,
      leaveYearStart: { kind: "LEAVE_YEAR_FROM_EMPLOYEE_START_DATE", month: null, day: null },
    }),
  ).toBe(
    "From a balance · 20 days a year, public holidays on top · Leave year from each person's start date",
  );
});

it("describes unlimited leave with its leave year", () => {
  expect(ruleLine(unlimited)).toBe("Unlimited · Leave year from 1 January");
});

it("describes recorded leave that does not count", () => {
  expect(ruleLine(recorded)).toBe("Recorded, doesn't count");
});

it("describes a planned allowance with its start date", () => {
  expect(plannedLine({ ...policy, yearlyEntitlement: { days: 22, daysPerWeek: 5 } })).toBe(
    "From 1 Jan 2027: 22 days a year, public holidays on top",
  );
});

it("describes a planned allowance with public holidays included", () => {
  expect(plannedLine({ ...policy, bankHolidays: "BANK_HOLIDAYS_INCLUDED_IN_ALLOWANCE" })).toBe(
    "From 1 Jan 2027: 20 days a year, public holidays included",
  );
});

it("describes planned unlimited leave with its start date", () => {
  expect(plannedLine(unlimited)).toBe("From 1 Jan 2027: Unlimited");
});

it("describes planned recorded leave with its start date", () => {
  expect(plannedLine(recorded)).toBe("From 1 Jan 2027: recorded, doesn't count");
});

it("says how many days carry over, and until when", () => {
  const useBy = { month: 3, day: 31 };

  expect(ruleLine({ ...policy, carryOver: { maxDays: 5, useBy } })).toContain(
    " · Up to 5 days carry over, use by 31 March · Leave year from ",
  );
  expect(ruleLine({ ...policy, carryOver: { maxDays: null, useBy: null } })).toContain(
    " · All unused days carry over · ",
  );
  expect(ruleLine({ ...policy, carryOver: { maxDays: 0, useBy: null } })).toBe(ruleLine(policy));
});

const policy: Parameters<typeof ruleLine>[0] = {
  startDate: "2027-01-01",
  balance: "BALANCE_FROM_ALLOWANCE",
  bankHolidays: "BANK_HOLIDAYS_ON_TOP_OF_ALLOWANCE",
  leaveYearStart: { kind: "LEAVE_YEAR_FROM_FIXED_DATE", month: 1, day: 1 },
  yearlyEntitlement: { days: 20, daysPerWeek: 5 },
};

const unlimited: Parameters<typeof ruleLine>[0] = {
  ...policy,
  balance: "UNLIMITED_BALANCE",
  bankHolidays: null,
  yearlyEntitlement: null,
};

const recorded: Parameters<typeof ruleLine>[0] = {
  ...policy,
  balance: "NO_BALANCE",
  bankHolidays: null,
  leaveYearStart: null,
  yearlyEntitlement: null,
};
