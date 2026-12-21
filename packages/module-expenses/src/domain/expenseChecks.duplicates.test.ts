import { addDays, formatShortDay, parseCalendarDate } from "@getbroccoli/sdk/dates";
import { describe, expect, it } from "vitest";

import { checkExpenses, refusalMessage } from "./expenseChecks";
import { context, meal, MEALS, TODAY } from "./expenseCheckSamples";

describe("checkExpenses duplicates", () => {
  it("warns about another expense with the same total, date and merchant", () => {
    const day = parseCalendarDate("2026-12-07")!;
    const checks = checkExpenses(
      [
        meal({
          spendDate: day,
          totalMinor: 2820n,
          lines: [{ categoryId: MEALS, amountMinor: 2820n }],
        }),
      ],
      context({
        others: [
          {
            id: "other",
            kind: "receipt",
            merchant: "Taxi",
            spendDate: day,
            totalMinor: 2820n,
            currency: "GBP",
            receiptHashes: [],
            readable: true,
          },
        ],
      }),
    );

    expect(checks).toEqual([
      {
        expenseId: "expense-1",
        code: "possible_duplicate",
        text: `Maybe a duplicate of Taxi · £28.20 · ${formatShortDay(day)}`,
        reason: null,
      },
    ]);
    expect(refusalMessage(checks)).toBeNull();
  });

  it("warns when another expense has the same receipt file", () => {
    const otherDay = addDays(TODAY, -1);
    const checks = checkExpenses(
      [meal({ merchant: "Cafe", receiptHashes: ["abc"] })],
      context({
        others: [
          {
            id: "other",
            kind: "receipt",
            merchant: "Different",
            spendDate: otherDay,
            totalMinor: 999n,
            currency: "GBP",
            receiptHashes: ["abc"],
            readable: true,
          },
        ],
      }),
    );

    expect(checks[0]).toMatchObject({
      code: "possible_duplicate",
      text: `Maybe a duplicate of Different · £9.99 · ${formatShortDay(otherDay)}`,
      reason: null,
    });
  });

  it("does not treat an expense as a duplicate of itself", () => {
    const expense = meal({ receiptHashes: ["abc"] });

    expect(
      checkExpenses(
        [expense],
        context({
          others: [
            {
              id: expense.id,
              kind: expense.kind,
              merchant: expense.merchant,
              spendDate: expense.spendDate,
              totalMinor: expense.totalMinor,
              currency: "GBP",
              receiptHashes: ["abc"],
              readable: true,
            },
          ],
        }),
      ),
    ).toEqual([]);
  });

  it("does not match two mileage expenses on total and date alone", () => {
    const journey = meal({ kind: "mileage", merchant: null, receiptCount: 0, receiptHashes: [] });

    expect(
      checkExpenses(
        [journey],
        context({
          others: [
            {
              id: "other",
              kind: "mileage",
              merchant: null,
              spendDate: journey.spendDate,
              totalMinor: journey.totalMinor,
              currency: "GBP",
              receiptHashes: [],
              readable: true,
            },
          ],
        }),
      ),
    ).toEqual([]);
  });

  it("does not name a duplicate the reader cannot open", () => {
    const checks = checkExpenses(
      [meal()],
      context({
        others: [
          {
            id: "hidden",
            kind: "receipt",
            merchant: "Taxi",
            spendDate: TODAY,
            totalMinor: 2800n,
            currency: "GBP",
            receiptHashes: ["secret"],
            readable: false,
          },
        ],
      }),
    );

    expect(checks).toEqual([
      {
        expenseId: "expense-1",
        code: "possible_duplicate",
        text: "Possible duplicate",
        reason: null,
      },
    ]);
  });
});
