import { parseCalendarDate } from "@getbroccoli/sdk/dates";
import { describe, expect, test } from "vitest";

import { type CategoryLimit, cutLines, type LimitedExpense } from "./categoryLimits";
import { MEALS, mealsLimit, TODAY } from "./expenseCheckSamples";

const YESTERDAY = parseCalendarDate("2026-12-17")!;

describe("pay up to the limit", () => {
  test("cuts each expense on its own for a limit per expense", () => {
    const pays = cutLines([spend("a", 3150n), spend("b", 1500n)], [upTo(2000n)], []);

    expect(pays).toEqual(new Map([["a", 2000n]]));
  });

  test("multiplies a limit per person by the people an expense covers", () => {
    const batch = [{ ...spend("a", 7000n), people: 3 }, spend("b", 2500n)];

    expect(cutLines(batch, [upTo(2000n, "per_person")], [])).toEqual(
      new Map([
        ["a", 6000n],
        ["b", 2000n],
      ]),
    );
  });

  test("shares one limit between the lines of an expense", () => {
    const lunch = spend("a", 1500n);
    const twoLines = { ...lunch, lines: [...lunch.lines, { ...lunch.lines[0]!, id: "a2" }] };

    expect(cutLines([twoLines], [upTo(2000n)], [])).toEqual(new Map([["a2", 500n]]));
  });

  test("pays the earliest spend first, then the one added first", () => {
    const batch = [spend("c", 1500n), spend("b", 1500n), spend("d", 1500n, YESTERDAY)];

    expect(cutLines(batch, [upTo(2000n, "per_month")], [])).toEqual(
      new Map([
        ["b", 500n],
        ["c", 0n],
      ]),
    );
  });

  test("starts a new limit each day", () => {
    const batch = [spend("a", 1500n), spend("b", 1500n, YESTERDAY)];

    expect(cutLines(batch, [upTo(2000n, "per_day")], [])).toEqual(new Map());
  });

  test("takes off what other claims already pay", () => {
    const used = {
      categoryId: MEALS,
      spendDate: TODAY,
      amountMinor: 3150n,
      paysMinor: 1200n,
      claimPaid: true,
    };

    expect(cutLines([spend("a", 1500n)], [upTo(2000n, "per_day")], [used])).toEqual(
      new Map([["a", 800n]]),
    );
  });

  test("pays nothing once the limit is used up", () => {
    const used = {
      categoryId: MEALS,
      spendDate: YESTERDAY,
      amountMinor: 2500n,
      paysMinor: null,
      claimPaid: true,
    };

    expect(cutLines([spend("a", 1500n)], [upTo(2000n, "per_month")], [used])).toEqual(
      new Map([["a", 0n]]),
    );
  });

  test("cuts nothing for a limit that warns or blocks", () => {
    const limits = [mealsLimit({ action: "warn" }), mealsLimit({ action: "block" })];

    expect(cutLines([spend("a", 9900n)], limits, [])).toEqual(new Map());
  });
});

function upTo(amountMinor: bigint, basis: CategoryLimit["basis"] = "per_expense"): CategoryLimit {
  return mealsLimit({ action: "pay_up_to_limit", amountMinor, basis });
}

function spend(id: string, amountMinor: bigint, spendDate = TODAY): LimitedExpense {
  return {
    id,
    spendDate,
    people: 1,
    lines: [{ id, categoryId: MEALS, amountMinor, paysMinor: null }],
  };
}
