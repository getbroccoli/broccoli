import { expect, it } from "vitest";

import { balanceLines, daysInYear } from "./balanceLines";

it("shows a single balance without a year label", () => {
  const lines = balanceLines(
    [
      {
        periodStart: "2026-01-01",
        balance: "BALANCE_FROM_ALLOWANCE",
        remainingBefore: 20,
        remainingAfter: 17.5,
        usedAfter: 2.5,
        expiringCarriedOver: null,
      },
    ],
    "Sam",
  );

  expect(lines).toEqual([
    { label: null, before: 20, after: 17.5, over: null, expiring: null, unlimited: null },
  ]);
});

it("labels each balance when the booking crosses leave years", () => {
  const lines = balanceLines(
    [
      {
        periodStart: "2026-01-01",
        balance: "BALANCE_FROM_ALLOWANCE",
        remainingBefore: 17.5,
        remainingAfter: 13.5,
        usedAfter: 6.5,
        expiringCarriedOver: null,
      },
      {
        periodStart: "2027-01-01",
        balance: "BALANCE_FROM_ALLOWANCE",
        remainingBefore: 20,
        remainingAfter: 19,
        usedAfter: 1,
        expiringCarriedOver: null,
      },
    ],
    "Sam",
  );

  expect(lines).toEqual([
    { label: "2026:", before: 17.5, after: 13.5, over: null, expiring: null, unlimited: null },
    { label: "2027:", before: 20, after: 19, over: null, expiring: null, unlimited: null },
  ]);
});

it.each([
  ["book", "0.5 days more than Sam has. You can still book it."],
  ["request", "0.5 days more than you have. You can still ask for it."],
] as const)("explains how to proceed beyond the balance in %s mode", (mode, over) => {
  const lines = balanceLines(
    [
      {
        periodStart: "2026-01-01",
        balance: "BALANCE_FROM_ALLOWANCE",
        remainingBefore: 2,
        remainingAfter: -0.5,
        usedAfter: 20.5,
        expiringCarriedOver: null,
      },
    ],
    "Sam",
    mode,
  );

  expect(lines).toEqual([
    {
      label: null,
      before: 2,
      after: -0.5,
      over,
      expiring: null,
      unlimited: null,
    },
  ]);
});

it("shows the used-after figure for an unlimited balance", () => {
  const lines = balanceLines(
    [
      {
        periodStart: "2026-01-01",
        balance: "UNLIMITED_BALANCE",
        remainingBefore: null,
        remainingAfter: null,
        usedAfter: 3,
        expiringCarriedOver: null,
      },
    ],
    "Sam",
  );

  expect(lines).toEqual([
    {
      label: null,
      before: null,
      after: null,
      over: null,
      expiring: null,
      unlimited: "Unlimited. 3 days used this year.",
    },
  ]);
});

it("says which carried-over days will have expired before the leave", () => {
  const lines = balanceLines(
    [
      {
        periodStart: "2027-01-01",
        balance: "BALANCE_FROM_ALLOWANCE",
        remainingBefore: 33.5,
        remainingAfter: 28.5,
        usedAfter: 5,
        expiringCarriedOver: { days: 5.5, date: "2027-03-31" },
      },
    ],
    "Sam",
  );

  expect(lines[0]!.expiring).toBe(
    "By then, unused carried-over days will have expired: 5.5 days. Last day to use them: 31 Mar 2027.",
  );
});

it("counts carried-over days in the days of the year", () => {
  expect(daysInYear({ entitlement: 28, carriedOver: 5.5 })).toBe(33.5);
});
