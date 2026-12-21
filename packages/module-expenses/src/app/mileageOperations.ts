import { invalidInput, parseUuid } from "@getbroccoli/sdk";
import type { SecurityContext } from "@getbroccoli/sdk/security";

import { MANAGE_SETTINGS } from "./categoryService";
import type { ExpensesDependencies } from "./dependencies";
import type { ExpenseView } from "./expenseView";
import {
  type MileageInput,
  type MileageQuoteRequest,
  mileageFields,
  mileageQuoteFor,
} from "./mileage";
import { applyCompanyRates, type MileageRateInput, readMileageRates } from "./mileageRates";
import {
  pricedExpenseWrites,
  type PricedWriteDependencies,
  requireEmployee,
} from "./pricedExpenseWrites";

/** Mileage reads and writes on the expense service. Receipts stay on that service. */
export function mileageOperations(
  dependencies: PricedWriteDependencies & Pick<ExpensesDependencies, "orm">,
) {
  const { orm, transact, logger, companyCurrency } = dependencies;
  const writes = pricedExpenseWrites(dependencies);
  return {
    createMileage: (ctx: SecurityContext, input: MileageInput): Promise<ExpenseView> =>
      writes.create(ctx, "mileage", (tx, employeeId, currency, excludeId) =>
        mileageFields(tx, employeeId, input, currency, excludeId),
      ),
    updateMileage: (
      ctx: SecurityContext,
      { expenseId, ...input }: MileageInput & { expenseId: string },
    ): Promise<ExpenseView> =>
      writes.replace(ctx, expenseId, "mileage", (tx, employeeId, currency, excludeId) =>
        mileageFields(tx, employeeId, input, currency, excludeId),
      ),
    async mileageQuote(ctx: SecurityContext, input: MileageQuoteRequest) {
      const employeeId = requireEmployee(ctx);
      const currency = await companyCurrency.read(ctx);
      const excludeId = input.expenseId ? parseUuid(input.expenseId) : null;
      if (input.expenseId && !excludeId) {
        throw invalidInput([{ field: "expenseId", code: "invalid" }]);
      }
      return mileageQuoteFor(orm, employeeId, input, currency, excludeId);
    },
    listMileageRates: () => readMileageRates(orm),
    async updateMileageRates(ctx: SecurityContext, input: readonly MileageRateInput[]) {
      ctx.require(MANAGE_SETTINGS);
      await transact((tx) => applyCompanyRates(tx, input));
      logger.info({ rateCount: input.length }, "Changed mileage rates");
    },
  };
}
