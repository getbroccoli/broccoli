import { moneyAmountText } from "@getbroccoli/web-sdk/format";

import type {
  ExpenseCreateInput,
  ExpenseForeignSource,
  ExpensePartsFragment,
  ExpenseVatRate,
} from "../__generated__/graphql";
import { linesSum, type Money } from "../expenseText";
import { shownRate } from "../foreignText";

/** One line as the form holds it: text as typed. */
export type LineValues = {
  categoryId: string;
  description: string;
  amount: string;
  vatRate: ExpenseVatRate;
};

/** A receipt paid in another currency, as the form holds the rate and the card total. */
export type ForeignDraft = {
  currency: string;
  source: ExpenseForeignSource;
  /** The rate field. Empty until the ECB rate arrives or the person types one. */
  rate: string;
  /** The card total in the company currency, when `source` is the card statement. */
  charged: string;
};

/** An expense as the form holds it; one line shows as plain fields until it is split. */
export type ExpenseValues = {
  merchant: string;
  spendDate: string;
  description: string;
  /** How many people it covers, as typed. */
  people: string;
  split: boolean;
  /** VAT as saved, including any receipt rounding, until prices change. */
  savedVat?: Money | null;
  lines: LineValues[];
  /** Null while the receipt is in the company currency. */
  foreign: ForeignDraft | null;
};

/** A line as it starts: standard-rated, the most common UK rate. */
export const NEW_LINE: LineValues = {
  categoryId: "",
  description: "",
  amount: "",
  vatRate: "STANDARD_20",
};

type SavedExpense = {
  merchant: string | null;
  spendDate: string | null;
  description?: string | null;
  people: number;
  total?: Money | null;
  vat?: Money | null;
  foreign?: {
    currency: string;
    rate: string;
    source: ExpenseForeignSource;
  } | null;
  lines: readonly {
    category: { id: string } | null;
    description?: string | null;
    amount: Money;
    original?: Money | null;
    vatRate: ExpenseVatRate;
  }[];
  /** The total printed on the receipt, when a reading stored one and no rate was found. */
  receiptTotal?: Money | null;
};

/** A typed description can stay while a replacement receipt fills the rest. */
export function hasNoDetails({
  merchant,
  filledFromReceipt,
  spendDate,
  total,
  lines,
}: Pick<
  ExpensePartsFragment,
  "merchant" | "filledFromReceipt" | "spendDate" | "total" | "lines"
>): boolean {
  return (
    merchant === null &&
    !filledFromReceipt.includes("DESCRIPTION") &&
    spendDate === null &&
    total === null &&
    lines.length === 0
  );
}

/** A new expense spent today. */
export function newValues(today: string): ExpenseValues {
  return {
    merchant: "",
    spendDate: today,
    description: "",
    people: "1",
    split: false,
    lines: [NEW_LINE],
    foreign: null,
  };
}

/** A field the person has edited, which a refetch must not overwrite. */
export type TouchedField =
  "merchant" | "spendDate" | "description" | "people" | "lines" | "foreign";

/** Keeps what the person typed and takes the server for the rest, in the server's key order, so a matching form compares equal. */
export function valuesAfterRefetch(
  local: ExpenseValues,
  touched: ReadonlySet<TouchedField>,
  baseline: ExpenseValues,
  server: ExpenseValues,
): ExpenseValues {
  const { split, lines } = linesAfterRefetch(local, touched, baseline, server);
  return {
    ...server,
    merchant: touched.has("merchant") ? local.merchant : server.merchant,
    spendDate: touched.has("spendDate") ? local.spendDate : server.spendDate,
    description: touched.has("description") ? local.description : server.description,
    people: touched.has("people") ? local.people : server.people,
    split,
    lines,
    foreign: touched.has("foreign") ? local.foreign : server.foreign,
  };
}

/** A saved expense as the form edits it. An empty receipt starts as one blank line dated today. */
export function valuesOf(expense: SavedExpense, today = "", companyCurrency = ""): ExpenseValues {
  const unreadForeign = foreignFromReceipt(expense, companyCurrency);
  return {
    merchant: expense.merchant ?? "",
    spendDate: expense.spendDate ?? today,
    description: expense.description ?? "",
    people: String(expense.people),
    split: expense.lines.length > 1,
    savedVat: expense.vat ?? null,
    foreign: expense.foreign
      ? {
          currency: expense.foreign.currency,
          source: expense.foreign.source,
          rate: shownRate(expense.foreign.rate),
          charged: expense.total ? moneyAmountText(expense.total) : "",
        }
      : unreadForeign,
    lines: linesOf(expense, unreadForeign),
  };
}

/** A still-empty receipt in another currency, with no stored rate, opens the foreign fields on that total. */
function foreignFromReceipt(expense: SavedExpense, companyCurrency: string): ForeignDraft | null {
  const receipt = expense.receiptTotal;
  if (!receipt || !companyCurrency || receipt.currency === companyCurrency || expense.foreign) {
    return null;
  }
  if (expense.lines.length > 0 || expense.total) return null;
  return { currency: receipt.currency, source: "ECB_DAILY", rate: "", charged: "" };
}

/** What a refetch keeps. A save that just landed, or an untouched form, takes the server and is clean. */
export function valuesOnServer(
  local: ExpenseValues,
  touched: ReadonlySet<TouchedField>,
  baseline: ExpenseValues,
  server: ExpenseValues,
  pendingSave: ExpenseValues | null,
): { values: ExpenseValues; touched: ReadonlySet<TouchedField>; dirty: boolean } {
  if ((pendingSave !== null && sameValues(pendingSave, local)) || sameValues(local, baseline)) {
    return { values: server, touched: new Set(), dirty: false };
  }
  const values = valuesAfterRefetch(local, touched, baseline, server);
  return { values, touched, dirty: !sameValues(values, server) };
}

/** The form after a save has landed. The server wins even when it matches the baseline, so normalised text does not stay dirty. */
export function valuesAfterSettledSave(server: ExpenseValues): {
  values: ExpenseValues;
  touched: ReadonlySet<TouchedField>;
  dirty: false;
} {
  return { values: server, touched: new Set(), dirty: false };
}

function linesAfterRefetch(
  local: ExpenseValues,
  touched: ReadonlySet<TouchedField>,
  baseline: ExpenseValues,
  server: ExpenseValues,
): Pick<ExpenseValues, "split" | "lines"> {
  if (!touched.has("lines")) return server;
  if (local.split || baseline.split || touched.has("foreign")) return local;
  const before = baseline.lines[0];
  const edited = local.lines[0];
  if (before?.amount !== "" || edited?.amount !== "" || !server.lines[0]?.amount) return local;

  // A category or VAT choice made during scanning applies to the whole receipt.
  return {
    split: server.split,
    lines: server.lines.map((line) => ({
      ...line,
      categoryId: edited.categoryId === before.categoryId ? line.categoryId : edited.categoryId,
      vatRate: edited.vatRate === before.vatRate ? line.vatRate : edited.vatRate,
    })),
  };
}

function sameValues(left: ExpenseValues, right: ExpenseValues): boolean {
  return JSON.stringify(left) === JSON.stringify(right);
}

function linesOf(expense: SavedExpense, unreadForeign: ForeignDraft | null): LineValues[] {
  if (expense.lines.length === 0) {
    const receipt = unreadForeign ? expense.receiptTotal : null;
    return [receipt ? { ...NEW_LINE, amount: moneyAmountText(receipt) } : NEW_LINE];
  }
  return expense.lines.map((line) => ({
    categoryId: line.category?.id ?? "",
    description: line.description ?? "",
    amount: moneyAmountText(line.original ?? line.amount),
    vatRate: line.vatRate,
  }));
}

/** The input that saves the form, trimmed, with blank text left out. */
export function inputOf(values: ExpenseValues): ExpenseCreateInput {
  return {
    merchant: values.merchant.trim(),
    spendDate: values.spendDate,
    description: values.description.trim() || null,
    people: Number(values.people),
    lines: values.lines.map((line) => ({
      categoryId: line.categoryId,
      description: line.description.trim() || null,
      vatRate: line.vatRate,
      ...(values.foreign ? { original: line.amount.trim() } : { amount: line.amount.trim() }),
    })),
    ...(values.foreign ? { foreign: foreignInput(values.foreign) } : {}),
  };
}

function foreignInput(foreign: ForeignDraft): NonNullable<ExpenseCreateInput["foreign"]> {
  return {
    currency: foreign.currency,
    source: foreign.source,
    ...(foreign.source === "ENTERED_RATE" ? { rate: foreign.rate.trim() } : {}),
    ...(foreign.source === "CARD_STATEMENT" ? { chargedTotal: foreign.charged.trim() } : {}),
  };
}

/** Back to one line: the first line's category and rate, holding what the lines add up to. */
export function withoutSplit(values: ExpenseValues, currency: string): ExpenseValues {
  const first = values.lines[0] ?? NEW_LINE;
  const sum = linesSum(values.lines, currency);
  return {
    ...values,
    split: false,
    foreign: values.foreign ?? null,
    lines: [{ ...first, description: "", amount: sum ? moneyAmountText(sum.total) : first.amount }],
  };
}
