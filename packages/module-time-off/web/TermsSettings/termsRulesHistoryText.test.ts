import { expect, it } from "vitest";
import type { HistoryChange } from "@getbroccoli/web-sdk/people";

import { termsRulesChangeSentence } from "./termsRulesHistoryText";

/** The sentence for a change made on `madeOn`, as terms history asks for it. */
function termsChangeSentence(change: HistoryChange, madeOn: string) {
  return termsRulesChangeSentence({ ...change, madeOn });
}

it("names only the days when an allowance changes", () => {
  expect(rulesSentence(rules, "2027-01-01")).toBe(
    "changed Annual leave to 22 days a year from 1 Jan 2027",
  );
});

it("gives the whole rule when how the type counts changes", () => {
  expect(
    rulesSentence(
      {
        ...rules,
        startDate: TODAY,
        balance: "no_balance",
        entitlementDays: null,
        bankHolidays: null,
      },
      TODAY,
    ),
  ).toBe("changed Annual leave to recorded, doesn't count");
});

it("describes an offer from today without its date", () => {
  expect(
    termsChangeSentence(
      {
        field: "timeOff.family",
        newLabel: "Family leave",
        oldValue: null,
        newValue: JSON.stringify({ ...noBalance, startDate: TODAY }),
      },
      TODAY,
    ),
  ).toBe("offered Family leave: Recorded, doesn't count");
});

it("describes an offer from another day with its date", () => {
  expect(
    termsChangeSentence(
      {
        field: "timeOff.family",
        newLabel: "Family leave",
        oldValue: null,
        newValue: JSON.stringify({ ...noBalance, startDate: "2027-01-01" }),
      },
      TODAY,
    ),
  ).toBe("offered Family leave from 1 Jan 2027: Recorded, doesn't count");
});

it("describes cancelled rules with the type's name and cancelled start date", () => {
  expect(
    termsChangeSentence(
      {
        field: "timeOff.annual",
        newLabel: "Annual leave",
        oldValue: JSON.stringify({ ...rules, startDate: "2027-01-01" }),
        newValue: null,
      },
      TODAY,
    ),
  ).toBe("cancelled the change to Annual leave from 1 Jan 2027");
});

it("describes stopping a type from another day with its date", () => {
  expect(
    termsChangeSentence(
      {
        field: "timeOff.family",
        newLabel: "Family leave",
        oldValue: JSON.stringify({ ...noBalance, startDate: null }),
        newValue: JSON.stringify({ stopDate: "2027-01-01" }),
      },
      TODAY,
    ),
  ).toBe("stopped offering Family leave from 1 Jan 2027");
});

it("describes stopping a type on the day it was made without its date", () => {
  expect(
    termsChangeSentence(
      {
        field: "timeOff.family",
        newLabel: "Family leave",
        oldValue: JSON.stringify({ ...noBalance, startDate: null }),
        newValue: JSON.stringify({ stopDate: "2027-01-01" }),
      },
      "2027-01-01",
    ),
  ).toBe("stopped offering Family leave");
});

it("describes cancelling a planned stop with the type's name and stop date", () => {
  expect(
    termsChangeSentence(
      {
        field: "timeOff.family",
        newLabel: "Family leave",
        oldValue: JSON.stringify({ stopDate: "2027-01-01" }),
        newValue: null,
      },
      TODAY,
    ),
  ).toBe("cancelled stopping Family leave from 1 Jan 2027");
});

const TODAY = "2026-11-08";

const rules = {
  startDate: TODAY,
  balance: "balance_from_allowance",
  entitlementDays: 22,
  bankHolidays: "bank_holidays_on_top_of_allowance",
};

const noBalance = { balance: "no_balance", entitlementDays: null, bankHolidays: null };

/** The sentence for changing Annual leave from 20 days to `next`, starting on `startDate`. */
function rulesSentence(next: Record<string, unknown>, startDate: string) {
  return termsChangeSentence(
    {
      field: "timeOff.annual",
      newLabel: "Annual leave",
      oldValue: JSON.stringify({ ...rules, startDate: null, entitlementDays: 20 }),
      newValue: JSON.stringify({ ...next, startDate }),
    },
    TODAY,
  );
}
