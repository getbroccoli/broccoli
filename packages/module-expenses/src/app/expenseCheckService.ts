import { parseUuid } from "@getbroccoli/sdk";
import type { Orm, Tx } from "@getbroccoli/sdk/db";
import { todayInLondon, type CalendarDate } from "@getbroccoli/sdk/dates";
import { type Money, moneyText } from "@getbroccoli/sdk/money";
import { requireEmployee, type SecurityContext } from "@getbroccoli/sdk/security";

import {
  categoryRepository,
  type CountedLine,
  expenseRepository,
  settingsRepository,
  type StoredExpense,
  type StoredExpenseSettings,
  type StoredLine,
} from "../db";
import {
  type CategoryLimit,
  claimCurrency,
  type ExpenseCheck,
  paysTotal,
  refusalMessage,
  sum,
} from "../domain";
import { batchesOf, type BatchResult, evaluate, limitsOf, type ReceiptFact } from "./checkBatch";
import { claimedIds, claimNeeds, notClaimable, refusedClaim } from "./claimReady";
import type { ExpensesDependencies } from "./dependencies";
import { expenseNames } from "./expenseNames";
import {
  ONLY_EMPLOYEES_CLAIM,
  EXPENSE_RECORD_TYPE,
  expenseProperty,
  readableExpenses,
} from "./expenseRecordType";
import { type JourneyPay, mileageTotalsForClaim } from "./mileageReprice";
import type { SameReceiptService } from "./sameReceipts";

export type { ReceiptFact } from "./checkBatch";

/** Receipts and the company currency, both read before `claimExpenses` locks the expenses. */
export interface PreparedClaimCheck {
  receipts: ReadonlyMap<string, ReceiptFact>;
  currency: string;
}

/** What a claim would pay, and the expenses that pay less than their total. */
export interface ClaimQuote {
  total: Money;
  cuts: { expenseId: string; name: string; text: string }[];
  /** Why submitting would refuse this claim; null when it goes in. */
  refusal: string | null;
}

/**
 * The submit checks. Warnings are also what an unclaimed expense and its approver show.
 * Receipt facts are read on their own connection, before the claim transaction locks rows.
 */
export interface ExpenseCheckService {
  /** Files on the caller's readable expenses, for a claim that has not locked them yet. */
  prepareClaim(ctx: SecurityContext, employeeId: string): Promise<PreparedClaimCheck>;
  /** Warnings for these expenses the caller may read. An unreadable id is absent. */
  warningsFor(ctx: SecurityContext, ids: readonly string[]): Promise<Map<string, ExpenseCheck[]>>;
  /** The warning texts an approval of these expenses shows this reader, a shared receipt's too. */
  approvalNotes(
    ctx: SecurityContext,
    ids: readonly string[],
  ): Promise<Map<string, readonly string[]>>;
  /** What the caller's own expenses among these would pay as one claim. */
  quoteClaim(ctx: SecurityContext, ids: readonly string[]): Promise<ClaimQuote>;
  /**
   * What each line pays that a limit cut, by line id. Refuses the claim, and leaves it
   * unsubmitted, for the reasons `quoteClaim` gives. Runs inside the claim transaction, before
   * mileage is repriced. `prepared` was read before the lock.
   */
  claimPays(
    ctx: SecurityContext,
    tx: Tx,
    expenses: readonly StoredExpense[],
    prepared: PreparedClaimCheck,
  ): Promise<Map<string, bigint>>;
}

type CheckDeps = Pick<ExpensesDependencies, "orm" | "logger" | "records" | "companyCurrency"> & {
  sameReceipts: SameReceiptService;
  /** The day age is judged against. Defaults to today in London. */
  today?: () => CalendarDate;
};

export function createExpenseCheckService(deps: CheckDeps): ExpenseCheckService {
  return {
    prepareClaim: (ctx, employeeId) => prepareClaim(deps, ctx, employeeId),
    warningsFor: (ctx, ids) => warningsFor(deps, ctx, ids),
    approvalNotes: async (ctx, ids) => {
      const [warnings, sameReceipts] = await Promise.all([
        warningsFor(deps, ctx, ids),
        deps.sameReceipts.readSameReceipts(ctx, ids),
      ]);
      return notesOf(warnings, sameReceipts);
    },
    quoteClaim: (ctx, ids) => quoteClaim(deps, ctx, ids),
    claimPays: (ctx, tx, expenses, prepared) => claimPays(deps, ctx, tx, expenses, prepared),
  };
}

async function prepareClaim(
  deps: CheckDeps,
  ctx: SecurityContext,
  employeeId: string,
): Promise<PreparedClaimCheck> {
  const [receipts, currency] = await Promise.all([
    receiptFacts(deps, ctx, deps.orm, employeeId),
    deps.companyCurrency.read(ctx),
  ]);
  return { receipts, currency };
}

async function warningsFor(
  deps: CheckDeps,
  ctx: SecurityContext,
  ids: readonly string[],
): Promise<Map<string, ExpenseCheck[]>> {
  const unique = [...new Set(ids.flatMap((id) => parseUuid(id) ?? []))];
  if (unique.length === 0) return new Map();
  const readable = await readableExpenses(ctx, expenseProperty(deps.orm));
  const requested = await expenseRepository(deps.orm).findByIds(unique, readable);
  const result = new Map<string, ExpenseCheck[]>();
  for (const [employeeId, rows] of groupBy(requested, (row) => row.employeeId)) {
    const facts = await loadFacts(deps, ctx, deps.orm, employeeId, null);
    const wanted = new Set(rows.map((row) => row.id));
    for (const batch of batchesOf(rows, facts.expenses)) {
      for (const check of evaluate(batch, facts.lines, facts).checks) {
        if (!wanted.has(check.expenseId)) continue;
        result.set(check.expenseId, [...(result.get(check.expenseId) ?? []), check]);
      }
    }
  }
  return result;
}

async function quoteClaim(
  deps: CheckDeps,
  ctx: SecurityContext,
  expenseIds: readonly string[],
): Promise<ClaimQuote> {
  const employeeId = requireEmployee(ctx, ONLY_EMPLOYEES_CLAIM);
  const ids = claimedIds(expenseIds);
  const facts = await loadFacts(deps, ctx, deps.orm, employeeId, null);
  const wanted = new Set(ids);
  const byId = new Map(facts.expenses.map((expense) => [expense.id, expense]));
  // In the order asked for, as submitting prices them.
  const batch = ids.flatMap((id) => byId.get(id) ?? []);
  const currency = claimCurrency(batch) ?? facts.currency;
  const lines = facts.lines.filter(({ expenseId }) => wanted.has(expenseId));
  const { checks, mileage, minor, refusal } = await priceClaim(deps.orm, batch, lines, facts);
  const cuts = [
    ...checks.filter(({ code }) => code === "cut_to_limit"),
    ...batch.flatMap((expense) => mileageCut(expense, mileage.get(expense.id)) ?? []),
  ];
  return {
    total: { minor, currency },
    cuts: cuts.map(({ expenseId, text }) => ({
      expenseId,
      name: facts.names.get(expenseId)!,
      text,
    })),
    refusal: (await notClaimable(ctx, ids, batch))?.message ?? refusal,
  };
}

interface PricedClaim extends BatchResult {
  mileage: ReadonlyMap<string, JourneyPay>;
  minor: bigint;
  /** Everything that stops the claim; null when nothing does. */
  refusal: string | null;
}

/** What a claim of this batch pays and why it cannot go in, the same for its quote and its submit. */
async function priceClaim(
  db: Orm | Tx,
  batch: readonly StoredExpense[],
  lines: readonly StoredLine[],
  facts: Facts,
): Promise<PricedClaim> {
  const { checks, pays } = evaluate(batch, lines, facts);
  const mileage = await mileageTotalsForClaim(db, batch);
  // A journey has no category, so no limit cuts it.
  const minor =
    sum([...mileage.values()].map((pay) => pay.minor)) +
    paysTotal(
      lines.filter(({ expenseId }) => !mileage.has(expenseId)),
      pays,
    );
  const unpaid = batch.filter(({ id }) => mileage.get(id)?.payable === false);
  const reasons = refusalMessage([
    ...(await claimNeeds(db, batch, lines, facts.names)),
    ...unpaid.map(
      ({ id }) =>
        `${facts.names.get(id)!} pays nothing at the current mileage rates, so it can’t be claimed.`,
    ),
    ...checks.flatMap(({ reason }) => reason ?? []),
  ]);
  const limitsUsedUp = pays.size > 0 && minor === 0n;
  return {
    checks,
    pays,
    mileage,
    minor,
    refusal: reasons ?? (limitsUsedUp ? "This claim pays nothing: its limits are used up." : null),
  };
}

/** A journey that pays less than it shows: its miles pass the full rate, or the rate went down. */
function mileageCut(
  { id, totalMinor, totalCurrency: currency }: StoredExpense,
  pays: JourneyPay | undefined,
): { expenseId: string; text: string } | null {
  if (pays === undefined || totalMinor === null || pays.minor >= totalMinor) return null;
  const amounts = `${moneyText({ minor: pays.minor, currency })} of ${moneyText({ minor: totalMinor, currency })}`;
  const reason = pays.pastFullRate
    ? "Miles after 10,000 in a tax year are paid at the lower rate."
    : "The mileage rate has changed since you added this.";
  return { expenseId: id, text: `You get ${amounts}. ${reason}` };
}

async function claimPays(
  deps: CheckDeps,
  ctx: SecurityContext,
  tx: Tx,
  expenses: readonly StoredExpense[],
  prepared: PreparedClaimCheck,
): Promise<Map<string, bigint>> {
  const employeeId = expenses[0]?.employeeId;
  if (!employeeId) return new Map();
  const facts = await loadFacts(deps, ctx, tx, employeeId, prepared);
  const lines = await expenseRepository(tx).linesOf(expenses.map((expense) => expense.id));
  const { checks, pays, refusal } = await priceClaim(tx, expenses, lines, facts);
  if (!refusal) return pays;
  deps.logger.info(
    { employeeId, expenseCount: expenses.length, codes: blockingCodes(checks) },
    "Refused an expense claim",
  );
  throw refusedClaim(refusal);
}

interface Facts {
  expenses: StoredExpense[];
  owned: StoredExpense[];
  names: ReadonlyMap<string, string>;
  lines: StoredLine[];
  receipts: ReadonlyMap<string, ReceiptFact>;
  settings: StoredExpenseSettings;
  limits: CategoryLimit[];
  counted: CountedLine[];
  currency: string;
  today: CalendarDate;
}

async function loadFacts(
  deps: CheckDeps,
  ctx: SecurityContext,
  db: Orm | Tx,
  employeeId: string,
  prepared: PreparedClaimCheck | null,
): Promise<Facts> {
  const readable = await readableExpenses(ctx, expenseProperty(deps.orm));
  const repository = expenseRepository(db);
  // A transaction has one connection, so these reads run one after another.
  const expenses = await repository.findByEmployee(employeeId, readable);
  const owned = await repository.findAllByEmployee(employeeId);
  const names = await expenseNames(db, owned);
  const settings = await settingsRepository(db).read();
  const categories = await categoryRepository(db).list();
  const counted = await repository.countedLines(employeeId);
  const currency = prepared ? prepared.currency : await deps.companyCurrency.read(ctx);
  const receipts = prepared?.receipts ?? (await receiptFacts(deps, ctx, db, employeeId));
  const lines = prepared ? [] : await repository.linesOf(expenses.map((expense) => expense.id));
  return {
    expenses,
    owned,
    names,
    lines,
    receipts,
    settings,
    limits: limitsOf(categories),
    counted,
    currency,
    today: (deps.today ?? todayInLondon)(),
  };
}

async function receiptFacts(
  deps: CheckDeps,
  ctx: SecurityContext,
  db: Orm | Tx,
  employeeId: string,
): Promise<Map<string, ReceiptFact>> {
  const readable = await readableExpenses(ctx, expenseProperty(deps.orm));
  const expenses = await expenseRepository(db).findByEmployee(employeeId, readable);
  const attachments = await deps.records.listAttachments(
    ctx,
    EXPENSE_RECORD_TYPE,
    expenses.map((expense) => expense.id),
  );
  return new Map(
    [...attachments].map(([id, files]) => [
      id,
      { count: files.length, hashes: files.map((file) => file.sha256) },
    ]),
  );
}

function notesOf(
  ...sources: ReadonlyMap<string, readonly { text: string }[]>[]
): Map<string, readonly string[]> {
  const ids = new Set(sources.flatMap((source) => [...source.keys()]));
  return new Map(
    [...ids].map((id) => [
      id,
      sources.flatMap((source) => (source.get(id) ?? []).map(({ text }) => text)),
    ]),
  );
}

function blockingCodes(checks: readonly ExpenseCheck[]): string[] {
  return [...new Set(checks.filter((check) => check.reason !== null).map((check) => check.code))];
}

function groupBy<T>(rows: readonly T[], key: (row: T) => string): Map<string, T[]> {
  const groups = new Map<string, T[]>();
  for (const row of rows) {
    const id = key(row);
    groups.set(id, [...(groups.get(id) ?? []), row]);
  }
  return groups;
}
