import { invalidInput } from "@getbroccoli/sdk";
import type { SecurityContext } from "@getbroccoli/sdk/security";
import { parseMoneyAmount, type Money } from "@getbroccoli/sdk/money";

import { MAX_SPEND_AGE_DAYS, settingsRepository, type StoredExpenseSettings } from "../db";
import { MANAGE_SETTINGS } from "./categoryService";
import type { ExpensesDependencies } from "./dependencies";

/** Expense options as a screen reads them, with the threshold in the company currency. */
export interface ExpenseSettingsView {
  vatRegistered: boolean;
  receiptRequiredAbove: Money;
  maxSpendAgeDays: number;
}

/** Everything the expense settings query returns, including the foreign-rate tolerance. */
export interface ExpenseSettingsModel extends ExpenseSettingsView {
  foreignRateTolerancePercent: number;
  ratesAvailable: boolean;
  drivingDistanceAvailable: boolean;
}

/** What an admin sends to replace the options. Amounts are major-unit text, such as "10.00". */
export interface ExpenseSettingsInput {
  vatRegistered: boolean;
  receiptRequiredAbove: string;
  maxSpendAgeDays: number;
}

/** VAT, the receipt threshold and how old a spend may be. Any signed-in person reads them. */
export interface SettingsService {
  read(ctx: SecurityContext): Promise<ExpenseSettingsView>;
  /** Replaces the options. An employee is told they cannot. */
  update(ctx: SecurityContext, input: ExpenseSettingsInput): Promise<ExpenseSettingsView>;
}

export function createSettingsService({
  orm,
  logger,
  companyCurrency,
}: Pick<ExpensesDependencies, "orm" | "logger" | "companyCurrency">): SettingsService {
  const repository = settingsRepository(orm);
  const view = async (ctx: SecurityContext, settings: StoredExpenseSettings) => ({
    vatRegistered: settings.vatRegistered,
    receiptRequiredAbove: {
      minor: settings.receiptRequiredAboveMinor,
      currency: await companyCurrency.read(ctx),
    },
    maxSpendAgeDays: settings.maxSpendAgeDays,
  });
  return {
    read: async (ctx) => view(ctx, await repository.read()),
    async update(ctx, input) {
      ctx.require(MANAGE_SETTINGS);
      const settings = parsedSettings(input, await companyCurrency.read(ctx));
      const saved = await repository.update(settings);
      logger.info(
        {
          vatRegistered: saved.vatRegistered,
          maxSpendAgeDays: saved.maxSpendAgeDays,
          receiptRequiredAboveMinor: saved.receiptRequiredAboveMinor.toString(),
        },
        "Changed expense settings",
      );
      return view(ctx, saved);
    },
  };
}

function parsedSettings(input: ExpenseSettingsInput, currency: string): StoredExpenseSettings {
  const amount = parseMoneyAmount(input.receiptRequiredAbove, currency);
  const age = input.maxSpendAgeDays;
  const ageOk = Number.isInteger(age) && age >= 0 && age <= MAX_SPEND_AGE_DAYS;
  const refused = [
    ...(amount === null || amount.minor < 0n
      ? [{ field: "receiptRequiredAbove", code: "invalid" }]
      : []),
    ...(ageOk ? [] : [{ field: "maxSpendAgeDays", code: "invalid" }]),
  ];
  if (refused.length > 0 || amount === null) throw invalidInput(refused);
  return {
    vatRegistered: input.vatRegistered,
    receiptRequiredAboveMinor: amount.minor,
    maxSpendAgeDays: age,
  };
}
