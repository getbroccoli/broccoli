import { expect, it } from "vitest";

import { ownRulesChangeSentence } from "./ownRulesHistoryText";

it("describes giving a person their own time off rules", () => {
  const sentence = ownRulesChangeSentence({
    field: "timeOff.annual-leave",
    oldValue: JSON.stringify({ startDate: "2027-01-01", rules: null }),
    newValue: JSON.stringify({ startDate: "2027-01-01", rules: twentyFiveDays }),
    oldLabel: "Annual leave",
    newLabel: "Annual leave",
  });

  expect(sentence).toBe(
    "gave them their own Annual leave, 25 days a year, public holidays on top, from 1 Jan 2027",
  );
});

it("describes changing a person's own time off rules", () => {
  const sentence = ownRulesChangeSentence({
    field: "timeOff.annual-leave",
    oldValue: JSON.stringify({
      startDate: "2027-01-01",
      rules: { ...twentyFiveDays, entitlementDays: 22 },
    }),
    newValue: JSON.stringify({ startDate: "2027-01-01", rules: twentyFiveDays }),
    oldLabel: "Annual leave",
    newLabel: "Annual leave",
  });

  expect(sentence).toBe(
    "changed their own Annual leave to 25 days a year, public holidays on top, from 1 Jan 2027",
  );
});

it("says until when days carry over, and when they stop carrying over", () => {
  const plain = JSON.stringify({ startDate: "2027-01-01", rules: twentyFiveDays });
  const carrying = JSON.stringify({
    startDate: "2027-01-01",
    rules: { ...twentyFiveDays, carryOver: { maxDays: 5, useBy: { month: 3, day: 31 } } },
  });
  const sentence = (oldValue: string, newValue: string) =>
    ownRulesChangeSentence({
      field: "timeOff.annual-leave",
      oldValue,
      newValue,
      oldLabel: "Annual leave",
      newLabel: "Annual leave",
    });

  expect(sentence(plain, carrying)).toBe(
    "changed their own Annual leave to 25 days a year, public holidays on top, up to 5 days carry over, use by 31 March, from 1 Jan 2027",
  );
  expect(sentence(carrying, plain)).toBe(
    "changed their own Annual leave to 25 days a year, public holidays on top, unused days don't carry over, from 1 Jan 2027",
  );
});

it("describes changing a person's own time off rules to unlimited in lower case", () => {
  const sentence = ownRulesChangeSentence({
    field: "timeOff.annual-leave",
    oldValue: JSON.stringify({ startDate: "2027-01-01", rules: twentyFiveDays }),
    newValue: JSON.stringify({
      startDate: "2027-01-01",
      rules: { balance: "unlimited_balance", entitlementDays: null, bankHolidays: null },
    }),
    oldLabel: "Annual leave",
    newLabel: "Annual leave",
  });

  expect(sentence).toBe("changed their own Annual leave to unlimited, from 1 Jan 2027");
});

it("describes returning a person to their terms' time off rules", () => {
  const sentence = ownRulesChangeSentence({
    field: "timeOff.annual-leave",
    oldValue: JSON.stringify({ startDate: "2028-01-01", rules: twentyFiveDays }),
    newValue: JSON.stringify({ startDate: "2028-01-01", rules: null }),
    oldLabel: "Annual leave",
    newLabel: "Annual leave",
  });

  expect(sentence).toBe("put them back on their terms’ Annual leave from 1 Jan 2028");
});

it.each(["own rules", "a return to the terms"])(
  "describes cancelling %s for a time off type",
  (cancelled) => {
    const sentence = ownRulesChangeSentence({
      field: "timeOff.annual-leave",
      oldValue: JSON.stringify({
        startDate: "2027-01-01",
        rules: cancelled === "own rules" ? twentyFiveDays : null,
      }),
      newValue: null,
      oldLabel: "Annual leave",
      newLabel: "Annual leave",
    });

    expect(sentence).toBe("cancelled the change to their Annual leave from 1 Jan 2027");
  },
);

const twentyFiveDays = {
  balance: "balance_from_allowance",
  entitlementDays: 25,
  bankHolidays: "bank_holidays_on_top_of_allowance",
};
