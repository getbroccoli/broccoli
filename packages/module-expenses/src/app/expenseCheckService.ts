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
import { batchesOf, evaluate, limitsOf, type ReceiptFact } from "./checkBatch";
import { claimedIds, claimNeeds, notClaimable, refusedClaim } from "./claimReady";
import type { ExpensesDependencies } from "./dependencies";
import { expenseNames } from "./expenseNames";
import {
  ONLY_EMPLOYEES_CLAIM,
  EXPENSE_RECORD_TYPE,
  expenseProperty,
  readableExpenses,
} from "./expenseRecordType";
import { type JourneyPay, mileageTotalsForClaim, unpaidJourney } from "./mileageReprice";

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
  /** The warning texts an approval of these expenses shows this reader. */
  approvalNotes(
    ctx: SecurityContext,
    ids: readonly string[],
  ): Promise<Map<string, readonly string[]>>;
  /** What the caller's own expenses among these would pay as one claim. */
  quoteClaim(ctx: SecurityContext, ids: readonly string[]): Promise<ClaimQuote>;
  /**
   * What each line pays that a limit cut, by line id. Refuses the claim, and leaves it
   * unsubmitted, when a check blocks or limits leave nothing to pay. Runs inside the claim
   * transaction after mileage is repriced. `prepared` was read before the lock.
   */
  claimPays(
    ctx: SecurityContext,
    tx: Tx,
    expenses: readonly StoredExpense[],
    prepared: PreparedClaimCheck,
  ): Promise<Map<string, bigint>>;
}

type CheckDeps = Pick<ExpensesDependencies, "orm" | "logger" | "records" | "companyCurrency"> & {
  /** The day age is judged against. Defaults to today in London. */
  today?: () => CalendarDate;
};

export function createExpenseCheckService(deps: CheckDeps): ExpenseCheckService {
  return {
    prepareClaim: (ctx, employeeId) => prepareClaim(deps, ctx, employeeId),
    warningsFor: (ctx, ids) => warningsFor(deps, ctx, ids),
    approvalNotes: async (ctx, ids) => notesOf(await warningsFor(deps, ctx, ids)),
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
  const { checks, pays } = evaluate(batch, lines, facts);
  // A journey has no category, so no limit cuts it.
  const mileage = await mileageTotalsForClaim(deps.orm, batch);
  const minor =
    sum([...mileage.values()].map((pay) => pay.minor)) +
    paysTotal(
      lines.filter(({ expenseId }) => !mileage.has(expenseId)),
      pays,
    );
  const unpaid = batch.find(({ id }) => mileage.get(id)?.payable === false);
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
    refusal:
      (await notClaimable(ctx, ids, batch))?.message ??
      (await claimNeeds(deps.orm, batch)) ??
      (unpaid ? unpaidJourney(facts.names.get(unpaid.id)!) : claimRefusal(checks, pays, minor)),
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
  const { checks, pays } = evaluate(expenses, lines, facts);
  const message = claimRefusal(checks, pays, paysTotal(lines, pays));
  if (!message) return pays;
  deps.logger.info(
    { employeeId, expenseCount: expenses.length, codes: blockingCodes(checks) },
    "Refused an expense claim",
  );
  throw refusedClaim(message);
}

/** Why a claim cannot go in: a check blocks it, or limits leave nothing of its `total`. */
function claimRefusal(
  checks: readonly ExpenseCheck[],
  pays: ReadonlyMap<string, bigint>,
  total: bigint,
): string | null {
  const paysNothing = pays.size > 0 && total === 0n;
  return (
    refusalMessage(checks) ??
    (paysNothing ? "This claim pays nothing: its limits are used up." : null)
  );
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
  warnings: ReadonlyMap<string, readonly ExpenseCheck[]>,
): Map<string, readonly string[]> {
  return new Map([...warnings].map(([id, checks]) => [id, checks.map((check) => check.text)]));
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
