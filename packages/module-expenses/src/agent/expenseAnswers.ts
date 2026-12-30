import { moneyAmountText } from "@getbroccoli/sdk/money";

import type { ClaimView, ExpenseView, LineView, UnconvertedView } from "../app";

/** One line as an agent reads it. Amounts are decimal text, such as "12.50". */
export interface AgentExpenseLine {
  categoryId: string | null;
  /** The category's name, so the agent can show it without another lookup. Null on a mileage band. */
  categoryName: string | null;
  description: string | null;
  amount: string;
  vatRate: string;
  vat: string;
  miles: string | null;
  ratePence: number | null;
}

/** One line of a foreign receipt that waits for an exchange rate. `original` is in the receipt's currency. */
export interface AgentUnconvertedLine {
  categoryId: string | null;
  categoryName: string | null;
  description: string | null;
  original: string;
  vatRate: string;
}

/** What a foreign receipt holds before it has an amount in the company currency. */
export interface AgentUnconverted {
  currency: string;
  total: string;
  lines: AgentUnconvertedLine[];
}

/** An expense on a list: enough to choose one, without its lines. */
export interface AgentExpenseSummary {
  expenseId: string;
  status: string;
  kind: string;
  /** Null while an empty receipt has no date yet. */
  spendDate: string | null;
  merchant: string | null;
  description: string | null;
  people: number;
  /** Null while an empty receipt has no total yet, or a foreign one waits for an exchange rate. */
  total: string | null;
  /** The currency of `total`, and null with it. */
  currency: string | null;
  claimId: string | null;
  rejectedFromClaimId: string | null;
  decisionComment: string | null;
  miles: string | null;
  lineCount: number;
  link: string;
}

/** An expense with the lines the person entered, or the bands a journey priced. */
export interface AgentExpenseDetail extends AgentExpenseSummary {
  /** Set only while a foreign receipt waits for an exchange rate. `lines` is then empty. */
  unconverted: AgentUnconverted | null;
  lines: AgentExpenseLine[];
}

/** A receipt image. The url is for the person in Broccoli; an agent cannot download it. */
export interface AgentReceipt {
  attachmentId: string;
  name: string;
  url: string;
}

/** One expense inside a claim, with the receipts attached to it. */
export interface AgentClaimExpense extends AgentExpenseDetail {
  receipts: AgentReceipt[];
}

/** A claim as a list shows it. */
export interface AgentClaimSummary {
  claimId: string;
  status: string;
  title: string | null;
  total: string;
  currency: string;
  expenseCount: number;
  submittedAt: string;
  link: string;
}

/** A claim with the expenses in it, earliest spend first, rejected ones included. */
export interface AgentClaimDetail extends AgentClaimSummary {
  submittedTotal: string;
  paidOn: string | null;
  paymentMethod: string | null;
  paymentReference: string | null;
  paidTo: string | null;
  expenses: AgentClaimExpense[];
}

/** The person's own expenses, one page. `reason` is set when they have no employee record. */
export interface AgentExpenseList {
  expenses: AgentExpenseSummary[];
  hasMore: boolean;
  /** Pass this as `after` to read the next page. Null on the last page. */
  endCursor: string | null;
  reason: string | null;
}

/** The person's own claims, one page. `reason` is set when they have no employee record. */
export interface AgentClaimList {
  claims: AgentClaimSummary[];
  hasMore: boolean;
  /** Pass this as `after` to read the next page. Null on the last page. */
  endCursor: string | null;
  reason: string | null;
}

/** A category a line can use. A retired one stays so an old line still names it. */
export interface AgentCategory {
  id: string;
  name: string;
  active: boolean;
}

/** Every expense category, retired ones included. */
export interface AgentCategoryList {
  categories: AgentCategory[];
}

/** The expense as a list row, linked in the app. */
export function expenseSummary(expense: ExpenseView, origin: string): AgentExpenseSummary {
  return {
    expenseId: expense.id,
    status: expense.status,
    kind: expense.kind,
    spendDate: expense.spendDate,
    merchant: expense.merchant,
    description: expense.description,
    people: expense.people,
    total: expense.total === null ? null : moneyAmountText(expense.total),
    currency: expense.total?.currency ?? null,
    claimId: expense.claimId,
    rejectedFromClaimId: expense.rejectedFromClaimId,
    decisionComment: expense.decisionComment,
    miles: expense.mileage?.miles ?? null,
    lineCount: expense.lines.length + (expense.unconverted?.lines.length ?? 0),
    link: appLink(origin, `/expenses/${expense.id}`),
  };
}

/** The expense with its lines. `categoryNames` is id to name. */
export function expenseDetail(
  expense: ExpenseView,
  origin: string,
  categoryNames: ReadonlyMap<string, string>,
): AgentExpenseDetail {
  return {
    ...expenseSummary(expense, origin),
    unconverted: expense.unconverted && unconvertedOf(expense.unconverted, categoryNames),
    lines: expense.lines.map((line) => lineOf(line, categoryNames)),
  };
}

/** The claim as a list row. */
export function claimSummary(claim: ClaimView, origin: string): AgentClaimSummary {
  return {
    claimId: claim.id,
    status: claim.status,
    title: claim.title,
    total: moneyAmountText(claim.total),
    currency: claim.total.currency,
    expenseCount: claim.expenseCount,
    submittedAt: claim.submittedAt.toISOString(),
    link: appLink(origin, `/expenses/claims/${claim.id}`),
  };
}

/** The claim with its expenses. */
export function claimDetail(
  claim: ClaimView,
  expenses: AgentClaimExpense[],
  origin: string,
): AgentClaimDetail {
  return {
    ...claimSummary(claim, origin),
    submittedTotal: moneyAmountText(claim.submittedTotal),
    paidOn: claim.paidOn,
    paymentMethod: claim.paymentMethod,
    paymentReference: claim.paymentReference,
    paidTo: claim.paidTo,
    expenses,
  };
}

/** A same-origin path, already starting with `/`, as an absolute link for the agent's shell. */
export function appLink(origin: string, path: string): string {
  return `${origin}${path}`;
}

function unconvertedOf(
  { currency, total, lines }: UnconvertedView,
  categoryNames: ReadonlyMap<string, string>,
): AgentUnconverted {
  return {
    currency,
    total: moneyAmountText(total),
    lines: lines.map(({ categoryId, description, original, vatRate }) => ({
      categoryId,
      categoryName: nameOf(categoryId, categoryNames),
      description,
      original: moneyAmountText(original),
      vatRate,
    })),
  };
}

function nameOf(categoryId: string | null, names: ReadonlyMap<string, string>): string | null {
  return categoryId ? (names.get(categoryId) ?? null) : null;
}

function lineOf(line: LineView, categoryNames: ReadonlyMap<string, string>): AgentExpenseLine {
  return {
    categoryId: line.categoryId,
    categoryName: nameOf(line.categoryId, categoryNames),
    description: line.description,
    amount: moneyAmountText(line.amount),
    vatRate: line.vatRate,
    vat: moneyAmountText(line.vat),
    miles: line.miles,
    ratePence: line.ratePence,
  };
}
