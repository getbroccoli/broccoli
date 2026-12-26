import { expect, it } from "vitest";

import { parseRules, versionFromRules, type TimeOffRules } from "./policyChange";
import type { PolicyVersion } from "./timeOffPolicy";

it.each([367, 20.3, -1, null, undefined])(
  "refuses invalid entitlement days %s",
  (entitlementDays) => {
    expect(() =>
      parseRules({
        balance: "balance_from_allowance",
        entitlementDays,
        bankHolidays: "bank_holidays_on_top_of_allowance",
      }),
    ).toThrowError(
      expect.objectContaining({
        code: "INVALID_INPUT",
        fieldErrors: [{ field: "rules.entitlementDays", code: "out_of_range" }],
      }),
    );
  },
);

it("requires a bank holiday choice for a balance from an allowance", () => {
  expect(() => parseRules({ balance: "balance_from_allowance", entitlementDays: 22 })).toThrowError(
    expect.objectContaining({
      code: "INVALID_INPUT",
      fieldErrors: [{ field: "rules.bankHolidays", code: "required" }],
    }),
  );
});

it("drops entitlement days and bank holidays when parsing unlimited rules", () => {
  const parsed = parseRules({
    balance: "unlimited_balance",
    entitlementDays: 22,
    bankHolidays: "bank_holidays_on_top_of_allowance",
  });

  expect(parsed).toEqual({
    balance: "unlimited_balance",
    entitlementDays: null,
    bankHolidays: null,
    carryOver: null,
  });
});

it.each([22, 28])("keeps the yearly cap when the new entitlement is %s days", (entitlementDays) => {
  const version = versionFromRules({ ...rules, entitlementDays }, current);

  expect(version.rules[0]).toEqual({
    kind: "yearly_entitlement",
    entitlementDays,
    entitlementDaysPerWeek: 5,
    maxDays: 28,
  });
});

it("drops the yearly cap when the new entitlement exceeds it", () => {
  const version = versionFromRules({ ...rules, entitlementDays: 29 }, current);

  expect(version.rules[0]).toEqual({
    kind: "yearly_entitlement",
    entitlementDays: 29,
    entitlementDaysPerWeek: 5,
    maxDays: null,
  });
});

it("keeps service steps when changing the yearly entitlement", () => {
  const version = versionFromRules(rules, current);

  expect(version.rules).toEqual([
    { kind: "yearly_entitlement", entitlementDays: 22, entitlementDaysPerWeek: 5, maxDays: 28 },
    { kind: "service_extra", afterYears: 2, extraDays: 1 },
    { kind: "service_extra", afterYears: 5, extraDays: 2 },
  ]);
});

it("keeps the current leave year when changing the yearly entitlement", () => {
  const version = versionFromRules(rules, current);

  expect(version.leaveYear).toEqual({ kind: "leave_year_from_employee_start_date" });
});

it("removes allowance rules and keeps the leave year when changing to unlimited leave", () => {
  const version = versionFromRules(
    { balance: "unlimited_balance", entitlementDays: null, bankHolidays: null, carryOver: null },
    current,
  );

  expect(version).toMatchObject({
    balance: "unlimited_balance",
    bankHolidays: null,
    leaveYear: { kind: "leave_year_from_employee_start_date" },
    rules: [],
  });
});

it("removes allowance rules and the leave year when changing to recorded leave", () => {
  const version = versionFromRules(
    { balance: "no_balance", entitlementDays: null, bankHolidays: null, carryOver: null },
    current,
  );

  expect(version).toMatchObject({
    balance: "no_balance",
    bankHolidays: null,
    leaveYear: null,
    rules: [],
  });
});

it.each([
  { carryOver: { maxDays: 366.5, useBy: null }, field: "maxDays", code: "out_of_range" },
  { carryOver: { maxDays: 5.3, useBy: null }, field: "maxDays", code: "out_of_range" },
  { carryOver: { maxDays: 5, useBy: { month: 2, day: 29 } }, field: "useBy", code: "invalid" },
  { carryOver: { maxDays: 5, useBy: { month: 13, day: 1 } }, field: "useBy", code: "invalid" },
])(
  "refuses to carry over $carryOver.maxDays days until $carryOver.useBy",
  ({ carryOver, field, code }) => {
    expect(() => parseRules({ ...rules, carryOver })).toThrowError(
      expect.objectContaining({ fieldErrors: [{ field: `rules.carryOver.${field}`, code }] }),
    );
  },
);

it("drops the last day when nothing carries over", () => {
  const parsed = parseRules({
    ...rules,
    carryOver: { maxDays: 0, useBy: { month: 3, day: 31 } },
  });

  expect(parsed.carryOver).toEqual({ maxDays: 0, useBy: null });
});

it("keeps what carries over when a change leaves it out", () => {
  const carryOver = { maxDays: 5, useBy: { month: 3, day: 31 } };

  const version = versionFromRules(parseRules({ ...rules, carryOver: undefined }), {
    ...current,
    carryOver,
  });

  expect(version.carryOver).toEqual(carryOver);
});

const rules: TimeOffRules = {
  balance: "balance_from_allowance",
  entitlementDays: 22,
  bankHolidays: "bank_holidays_on_top_of_allowance",
  carryOver: { maxDays: 0, useBy: null },
};

const current: PolicyVersion = {
  id: "current",
  timeOffPolicyId: "policy",
  status: "published",
  termsId: null,
  revision: 1,
  stops: false,
  balance: "balance_from_allowance",
  bankHolidays: "bank_holidays_included_in_allowance",
  carryOver: { maxDays: 0, useBy: null },
  leaveYear: { kind: "leave_year_from_employee_start_date" },
  rules: [
    {
      id: "yearly",
      kind: "yearly_entitlement",
      entitlementDays: 28,
      entitlementDaysPerWeek: 5,
      maxDays: 28,
    },
    { id: "two-years", kind: "service_extra", afterYears: 2, extraDays: 1 },
    { id: "five-years", kind: "service_extra", afterYears: 5, extraDays: 2 },
  ],
};
