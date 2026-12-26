import { describe, expect, it } from "vitest";

import {
  carriesOverUkLimit,
  carryOverError,
  carryOverInputOf,
  type CarryOverValues,
  carryOverValuesOf,
  type PolicyRulesValues,
} from "./carryOverValues";

it.each([
  { maxDays: 0, useBy: null },
  { maxDays: 5.5, useBy: { month: 3, day: 31 } },
  { maxDays: null, useBy: null },
])("sends back the rule it was opened with: %o", (rule) => {
  expect(carryOverInputOf(policy({ carryOver: carryOverValuesOf(rule) }))).toEqual(rule);
});

it("carries nothing over, and expires nothing, once None is chosen", () => {
  const chosen = { ...upTo("5"), kind: "NONE", useBy: { month: 3, day: 31 } } as const;

  expect(carryOverInputOf(policy({ carryOver: chosen }))).toEqual({ maxDays: 0, useBy: null });
});

it("has no carry-over rule for a type without an allowance", () => {
  const unlimited = policy({ balance: "UNLIMITED_BALANCE", carryOver: upTo("") });

  expect(carryOverInputOf(unlimited)).toBeNull();
  expect(carryOverError(unlimited)).toBeUndefined();
});

describe("the most days that carry over", () => {
  it.each(["0.5", "5", "366"])("accepts %s", (days) => {
    expect(carryOverError(policy({ carryOver: upTo(days) }))).toBeUndefined();
  });

  it.each(["", "0", "-1", "5.25", "366.5", "five"])("refuses '%s'", (days) => {
    expect(carryOverError(policy({ carryOver: upTo(days) }))).toBe(
      "Enter days from 0.5 to 366, in half days.",
    );
  });
});

it.each([
  { days: "28", onTop: false, carryOver: upTo("8"), over: false },
  { days: "28", onTop: false, carryOver: upTo("8.5"), over: true },
  { days: "20", onTop: true, carryOver: upTo("9"), over: true },
  {
    days: "28",
    onTop: false,
    carryOver: carryOverValuesOf({ maxDays: null, useBy: null }),
    over: true,
  },
  { days: "33", onTop: false, carryOver: upTo("10"), over: false },
])(
  "says whether $carryOver.kind $carryOver.days of $days days is above the UK limit: $over",
  ({ over, ...values }) => {
    expect(carriesOverUkLimit(policy(values))).toBe(over);
  },
);

function policy(values: Partial<PolicyRulesValues>): PolicyRulesValues {
  return {
    balance: "BALANCE_FROM_ALLOWANCE",
    days: "28",
    onTop: false,
    carryOver: carryOverValuesOf(null),
    ...values,
  };
}

function upTo(days: string): CarryOverValues {
  return { kind: "UP_TO", days, useBy: null };
}
