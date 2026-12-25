import { addDays, parseCalendarDate } from "@getbroccoli/sdk/dates";
import { describe, expect, it } from "vitest";

import { checkExpenses, type ExpenseCheck, refusalMessage } from "./expenseChecks";
import { context, line, meal, mealsLimit, MEALS, TODAY } from "./expenseCheckSamples";

describe("checkExpenses", () => {
  it("refuses a receipt over the threshold with no file", () => {
    const checks = checkExpenses(
      [
        meal({
          receiptCount: 0,
          receiptHashes: [],
          totalMinor: 1n,
          lines: [line({ amountMinor: 1n })],
        }),
      ],
      context(),
    );

    expect(checks).toEqual([
      {
        expenseId: "expense-1",
        code: "missing_receipt",
        text: "Missing receipt",
        reason: "Taxi needs a receipt.",
      },
    ]);
  });

  it("allows a receipt whose total equals the threshold", () => {
    const atThreshold = meal({
      receiptCount: 0,
      receiptHashes: [],
      totalMinor: 1000n,
      lines: [line({ amountMinor: 1000n })],
    });

    expect(checkExpenses([atThreshold], context({ receiptRequiredAboveMinor: 1000n }))).toEqual([]);
  });

  it("lets mileage go without a receipt", () => {
    const journey = meal({ kind: "mileage", merchant: null, receiptCount: 0, receiptHashes: [] });

    expect(checkExpenses([journey], context())).toEqual([]);
  });

  it("refuses a spend older than the maximum age", () => {
    const checks = checkExpenses(
      [meal({ merchant: "Cafe", spendDate: addDays(TODAY, -91) })],
      context(),
    );

    expect(checks).toEqual([
      {
        expenseId: "expense-1",
        code: "too_old",
        text: "Too old to claim",
        reason: "Cafe is too old to claim: a spend can be at most 90 days old.",
      },
    ]);
  });

  it("allows a spend on the earliest day", () => {
    expect(checkExpenses([meal({ spendDate: addDays(TODAY, -90) })], context())).toEqual([]);
  });

  it("does not age a spend that is already in a claim", () => {
    expect(
      checkExpenses(
        [meal({ merchant: "Cafe", spendDate: addDays(TODAY, -91), claimable: false })],
        context(),
      ),
    ).toEqual([]);
  });

  it("allows only today when the maximum age is zero", () => {
    expect(checkExpenses([meal()], context({ maxSpendAgeDays: 0 }))).toEqual([]);
    expect(
      checkExpenses([meal({ spendDate: addDays(TODAY, -1) })], context({ maxSpendAgeDays: 0 }))[0],
    ).toMatchObject({
      code: "too_old",
    });
  });

  it("refuses a spend dated after today", () => {
    const checks = checkExpenses([meal({ spendDate: addDays(TODAY, 1) })], context());

    expect(checks).toEqual([
      {
        expenseId: "expense-1",
        code: "in_future",
        text: "In the future",
        reason: "Taxi's spend date is in the future.",
      },
    ]);
  });

  it("refuses a meals line over a blocking per-expense limit", () => {
    const over = meal({ totalMinor: 2600n, lines: [line({ amountMinor: 2600n })] });
    const checks = checkExpenses([over], context({ limits: [mealsLimit()] }));

    expect(checks).toEqual([
      {
        expenseId: "expense-1",
        code: "over_limit",
        text: "Over the Meals limit",
        reason: "Meals is over its £25.00 an expense limit (£26.00 used).",
      },
    ]);
  });

  it("warns, and still allows submit, when the limit only warns", () => {
    const over = meal({ totalMinor: 2600n, lines: [line({ amountMinor: 2600n })] });
    const checks = checkExpenses([over], context({ limits: [mealsLimit({ action: "warn" })] }));

    expect(checks).toEqual([
      {
        expenseId: "expense-1",
        code: "over_limit",
        text: "Over the Meals limit",
        reason: null,
      },
    ]);
  });

  it("counts submitted meals on that day plus this claim", () => {
    const claim = meal({ totalMinor: 1000n, lines: [line({ amountMinor: 1000n })] });
    const checks = checkExpenses(
      [claim],
      context({
        limits: [mealsLimit({ basis: "per_day" })],
        used: [
          {
            categoryId: MEALS,
            spendDate: TODAY,
            amountMinor: 2000n,
            paysMinor: null,
            claimPaid: false,
          },
        ],
      }),
    );

    expect(checks[0]?.reason).toBe("Meals is over its £25.00 a day limit (£30.00 used).");
  });

  it("counts the full amount of a claimed line that an earlier limit cut", () => {
    const claim = meal({ totalMinor: 400n, lines: [line({ amountMinor: 400n })] });
    const cut = { amountMinor: 3150n, paysMinor: 2000n, claimPaid: false };
    const checks = checkExpenses(
      [claim],
      context({
        limits: [mealsLimit({ basis: "per_day" })],
        used: [{ categoryId: MEALS, spendDate: TODAY, ...cut }],
      }),
    );

    expect(checks.map(({ code }) => code)).toEqual(["over_limit"]);
  });

  it("leaves paid claims out of a limit that blocks", () => {
    const claim = meal({ totalMinor: 1000n, lines: [line({ amountMinor: 1000n })] });
    const paid = { amountMinor: 2000n, paysMinor: null, claimPaid: true };
    const checks = checkExpenses(
      [claim],
      context({
        limits: [mealsLimit({ basis: "per_day" })],
        used: [{ categoryId: MEALS, spendDate: TODAY, ...paid }],
      }),
    );

    expect(checks).toEqual([]);
  });

  it("counts a calendar month and ignores the month before", () => {
    const claim = meal({ totalMinor: 500n, lines: [line({ amountMinor: 500n })] });
    const checks = checkExpenses(
      [claim],
      context({
        limits: [mealsLimit({ basis: "per_month", amountMinor: 20000n })],
        used: [
          {
            categoryId: MEALS,
            spendDate: parseCalendarDate("2026-12-01")!,
            amountMinor: 19800n,
            paysMinor: null,
            claimPaid: false,
          },
          {
            categoryId: MEALS,
            spendDate: parseCalendarDate("2026-11-30")!,
            amountMinor: 50000n,
            paysMinor: null,
            claimPaid: false,
          },
        ],
      }),
    );

    expect(checks[0]?.reason).toBe("Meals is over its £200.00 a month limit (£203.00 used).");
  });

  it("allows a line equal to the limit", () => {
    const exact = meal({ totalMinor: 2500n, lines: [line({ amountMinor: 2500n })] });

    expect(checkExpenses([exact], context({ limits: [mealsLimit()] }))).toEqual([]);
  });

  it("judges a per-expense limit on that expense alone", () => {
    const mine = meal({
      totalMinor: 1000n,
      lines: [line({ amountMinor: 1000n })],
      receiptHashes: ["mine"],
    });
    const sibling = meal({
      id: "sibling",
      merchant: "Lunch",
      totalMinor: 3000n,
      lines: [line({ amountMinor: 3000n })],
      receiptHashes: ["sibling"],
    });
    const checks = checkExpenses(
      [mine, sibling],
      context({
        limits: [mealsLimit()],
        used: [
          {
            categoryId: MEALS,
            spendDate: TODAY,
            amountMinor: 100000n,
            paysMinor: null,
            claimPaid: false,
          },
        ],
      }),
    );

    expect(checks.map((check) => check.expenseId)).toEqual(["sibling"]);
  });

  it("adds two meals claimed together on the same day", () => {
    const first = meal({
      id: "a",
      totalMinor: 1500n,
      lines: [line({ amountMinor: 1500n })],
      receiptHashes: ["a"],
    });
    const second = meal({
      id: "b",
      merchant: "Lunch",
      totalMinor: 1500n,
      lines: [line({ amountMinor: 1500n })],
      receiptHashes: ["b"],
    });
    const checks = checkExpenses(
      [first, second],
      context({ limits: [mealsLimit({ basis: "per_day" })] }),
    );

    expect(checks.map((check) => check.reason)).toEqual([
      "Meals is over its £25.00 a day limit (£30.00 used).",
      "Meals is over its £25.00 a day limit (£30.00 used).",
    ]);
  });

  it("tells the employee what they get when a limit pays only part", () => {
    const parking = meal({ totalMinor: 3150n, lines: [line({ amountMinor: 3150n })] });
    const limit = mealsLimit({ action: "pay_up_to_limit", amountMinor: 2000n, basis: "per_day" });

    expect(textsOf(checkExpenses([parking], context({ limits: [limit] })))).toEqual([
      "You get £20.00 of £31.50. Meals pays up to £20.00 a day.",
    ]);
  });

  it("says what an expense pays in its own currency after the company changed its currency", () => {
    const parking = meal({ totalMinor: 3150n, lines: [line({ amountMinor: 3150n })] });
    const limit = mealsLimit({ action: "pay_up_to_limit", amountMinor: 2000n, basis: "per_day" });

    expect(
      textsOf(checkExpenses([parking], context({ currency: "EUR", limits: [limit] }))),
    ).toEqual(["You get £20.00 of £31.50. Meals pays up to €20.00 a day."]);
  });

  it("allows a limit per person for everyone the expense covers", () => {
    const lunch = meal({ totalMinor: 10000n, lines: [line({ amountMinor: 10000n })], people: 4 });

    expect(
      checkExpenses([lunch], context({ limits: [mealsLimit({ basis: "per_person" })] })),
    ).toEqual([]);
  });

  it("names the people when a limit per person blocks", () => {
    const lunch = meal({ totalMinor: 12000n, lines: [line({ amountMinor: 12000n })], people: 4 });
    const checks = checkExpenses(
      [lunch],
      context({ limits: [mealsLimit({ basis: "per_person" })] }),
    );

    expect(checks.map((check) => check.reason)).toEqual([
      "Meals is over its £25.00 a person limit for 4 people (£120.00 used).",
    ]);
  });

  it("names the one person when a limit per person pays only part", () => {
    const lunch = meal({ totalMinor: 3150n, lines: [line({ amountMinor: 3150n })] });
    const limit = mealsLimit({
      action: "pay_up_to_limit",
      amountMinor: 2000n,
      basis: "per_person",
    });

    expect(textsOf(checkExpenses([lunch], context({ limits: [limit] })))).toEqual([
      "You get £20.00 of £31.50. Meals pays up to £20.00 a person for 1 person.",
    ]);
  });

  it("tells the approver what a claimed expense pays", () => {
    const lines = [line({ amountMinor: 3150n, paysMinor: 2000n })];
    const parking = meal({ totalMinor: 3150n, lines, claimable: false });

    expect(textsOf(checkExpenses([parking], context()))).toEqual(["Pays £20.00 of £31.50"]);
  });

  it("warns when the receipt says another total", () => {
    const typo = meal({ totalMinor: 4120n, receiptTotal: { minor: 1420n, currency: "GBP" } });

    expect(textsOf(checkExpenses([typo], context()))).toEqual([
      "The receipt says £14.20, the total is £41.20.",
    ]);
  });

  it("does not compare a receipt in another currency", () => {
    const abroad = meal({ receiptTotal: { minor: 1420n, currency: "EUR" } });

    expect(checkExpenses([abroad], context())).toEqual([]);
  });
});

describe("refusalMessage", () => {
  it("names five problems and says when there are more", () => {
    const reasons = ["A", "B", "C", "D", "E", "F"].map((name) => `${name} is late.`);

    expect(refusalMessage(reasons)).toBe(
      "A is late. B is late. C is late. D is late. E is late. The claim has more problems.",
    );
  });
});

function textsOf(checks: ExpenseCheck[]): string[] {
  return checks.map((check) => check.text);
}
