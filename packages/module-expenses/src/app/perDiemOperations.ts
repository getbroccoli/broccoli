import { invalidInput, parseUuid } from "@getbroccoli/sdk";
import { requireEmployee, type SecurityContext } from "@getbroccoli/sdk/security";

import {
  type PerDiemRateChange,
  perDiemRepository,
  settingsRepository,
  type StoredPerDiemRate,
  type StoredPerDiemSettings,
} from "../db";
import { MANAGE_SETTINGS } from "./categoryService";
import type { ExpensesDependencies } from "./dependencies";
import { ONLY_EMPLOYEES_RECORD } from "./expenseRecordType";
import type { ExpenseView } from "./expenseView";
import {
  type PerDiemInput,
  perDiemFields,
  perDiemQuoteFor,
  type PerDiemQuoteView,
} from "./perDiem";
import {
  pricedExpenseWrites,
  type PricedWriteDependencies,
  savedExpense,
} from "./pricedExpenseWrites";

/** Most minor units one day rate may be, so a typo cannot pay a fortune. */
const MAX_RATE_MINOR = 100_000_000n;

/** Per diem reads and writes on the expense service. */
export interface PerDiemOperations {
  /** Records an unshared, not-claimed per diem expense of the caller, priced at the leave day's rates. */
  createPerDiem(ctx: SecurityContext, input: PerDiemInput): Promise<ExpenseView>;
  /** Replaces a not-claimed per diem expense; CONFLICT once it waits in a claim. */
  updatePerDiem(ctx: SecurityContext, input: PerDiemInput & { id: string }): Promise<ExpenseView>;
  /** The price of a trip now, without storing it. */
  perDiemQuote(
    ctx: SecurityContext,
    input: PerDiemInput & { expenseId?: string | null },
  ): Promise<PerDiemQuoteView>;
  /** The places abroad with HMRC and company day rates, matching `search` when given. */
  perDiemRates(ctx: SecurityContext, search?: string | null): Promise<StoredPerDiemRate[]>;
  /** Sets company day rates of places. HMRC rates stay as seeded. Needs expenses settings. */
  savePerDiemRates(ctx: SecurityContext, input: readonly PerDiemRateChange[]): Promise<void>;
  /** The company's UK rates and meal percents. Any signed-in caller. */
  perDiemSettings(ctx: SecurityContext): Promise<StoredPerDiemSettings>;
  /** Sets the UK rates and meal percents. Needs expenses settings. */
  savePerDiemSettings(
    ctx: SecurityContext,
    input: StoredPerDiemSettings,
  ): Promise<StoredPerDiemSettings>;
}

export function perDiemOperations(
  dependencies: PricedWriteDependencies & Pick<ExpensesDependencies, "orm" | "exchangeRates">,
): PerDiemOperations {
  const { orm, transact, logger, companyCurrency, exchangeRates } = dependencies;
  const writes = pricedExpenseWrites(dependencies);
  return {
    createPerDiem: (ctx, input) =>
      writes.create(ctx, "per_diem", (tx, _employeeId, currency) =>
        perDiemFields(tx, exchangeRates, input, currency),
      ),
    updatePerDiem: (ctx, { id, ...input }) =>
      writes.replace(ctx, id, "per_diem", (tx, _employeeId, currency) =>
        perDiemFields(tx, exchangeRates, input, currency),
      ),
    async perDiemQuote(ctx, { expenseId, ...input }) {
      const employeeId = requireEmployee(ctx, ONLY_EMPLOYEES_RECORD);
      const saved = await savedExpense(orm, employeeId, expenseId);
      const currency = saved?.totalCurrency ?? (await companyCurrency.read(ctx));
      return transact((tx) => perDiemQuoteFor(tx, exchangeRates, input, currency));
    },
    perDiemRates: (_ctx, search) => perDiemRepository(orm).listRates(search ?? undefined),
    async savePerDiemRates(ctx, input) {
      ctx.require(MANAGE_SETTINGS);
      const changes = input.map(parseRateChange);
      await transact(async (tx) => {
        const rates = perDiemRepository(tx);
        for (const change of changes) {
          if (!(await rates.setCompany(change)))
            throw invalidInput([{ field: "id", code: "unknown" }]);
        }
      });
      logger.info({ rateCount: changes.length }, "Changed per diem rates");
    },
    perDiemSettings: () => settingsRepository(orm).readPerDiem(),
    async savePerDiemSettings(ctx, input) {
      ctx.require(MANAGE_SETTINGS);
      const refused = settingsRefusals(input);
      if (refused.length > 0) throw invalidInput(refused);
      const saved = await transact((tx) => settingsRepository(tx).updatePerDiem(input));
      logger.info({}, "Changed per diem settings");
      return saved;
    },
  };
}

function parseRateChange(change: PerDiemRateChange): PerDiemRateChange {
  const id = parseUuid(change.id);
  const refused = [
    ...(id ? [] : [{ field: "id", code: "invalid" }]),
    ...(["over5hMinor", "over10hMinor", "fullDayMinor"] as const).flatMap((field) =>
      validMinor(change[field]) ? [] : [{ field, code: "invalid" }],
    ),
  ];
  if (refused.length > 0) throw invalidInput(refused);
  return { ...change, id: id! };
}

function settingsRefusals(input: StoredPerDiemSettings) {
  const minors = [
    "ukFiveHourMinor",
    "ukTenHourMinor",
    "ukFifteenHourMinor",
    "ukLateMinor",
  ] as const;
  const percents = ["breakfastPercent", "lunchPercent", "dinnerPercent"] as const;
  return [
    ...minors.flatMap((field) => (validMinor(input[field]) ? [] : [{ field, code: "invalid" }])),
    ...percents.flatMap((field) =>
      Number.isInteger(input[field]) && input[field] >= 0 && input[field] <= 100
        ? []
        : [{ field, code: "invalid" }],
    ),
  ];
}

function validMinor(minor: bigint): boolean {
  return minor >= 0n && minor <= MAX_RATE_MINOR;
}
