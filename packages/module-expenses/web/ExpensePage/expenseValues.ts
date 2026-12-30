import { moneyAmountText } from "@getbroccoli/web-sdk/format";

import type {
  ExpenseCreateInput,
  ExpenseForeignSource,
  ExpensePartsFragment,
  ExpenseReceiptField,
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
  /** What a foreign receipt holds while it waits for an exchange rate; `lines` is then empty. */
  unconverted?: {
    currency: string;
    lines: readonly {
      category: { id: string } | null;
      description?: string | null;
      original: Money;
      vatRate: ExpenseVatRate;
    }[];
  } | null;
  filledFromReceipt?: readonly ExpenseReceiptField[];
  receiptReadFoundNothing?: boolean;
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
  unconverted,
}: Pick<ExpensePartsFragment, "merchant" | "filledFromReceipt" | "spendDate" | "total" | "lines"> &
  Pick<SavedExpense, "unconverted">): boolean {
  return (
    merchant === null &&
    !filledFromReceipt.includes("DESCRIPTION") &&
    spendDate === null &&
    total === null &&
    lines.length === 0 &&
    !unconverted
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
  | "merchant"
  | "spendDate"
  | "description"
  | "people"
  | "lines"
  | "foreign"
  | "category"
  | "vatRate";

/** An initial category or VAT choice applies to every item, even if the receipt is replaced. */
export function touchedFields(prev: ExpenseValues, next: ExpenseValues): TouchedField[] {
  const fields: TouchedField[] = [];
  if (prev.merchant !== next.merchant) fields.push("merchant");
  if (prev.spendDate !== next.spendDate) fields.push("spendDate");
  if (prev.description !== next.description) fields.push("description");
  if (prev.people !== next.people) fields.push("people");
  const before = prev.lines[0];
  const after = next.lines[0];
  if (
    !prev.split &&
    !next.split &&
    before &&
    after &&
    before.amount === after.amount &&
    before.description === after.description
  ) {
    if (before.categoryId !== after.categoryId) fields.push("category");
    if (before.vatRate !== after.vatRate) fields.push("vatRate");
  } else if (
    prev.split !== next.split ||
    JSON.stringify(prev.lines) !== JSON.stringify(next.lines)
  ) {
    fields.push("lines");
  }
  if (JSON.stringify(prev.foreign) !== JSON.stringify(next.foreign)) fields.push("foreign");
  return fields;
}

/** Keeps what the person typed and takes the server for the rest, in the server's key order, so a matching form compares equal. */
export function valuesAfterRefetch(
  local: ExpenseValues,
  touched: ReadonlySet<TouchedField>,
  server: ExpenseValues,
): ExpenseValues {
  // An amount and its currency must come from the same edit.
  const keepLines =
    touched.has("lines") ||
    (touched.has("foreign") && local.foreign?.currency !== server.foreign?.currency);
  return {
    ...server,
    merchant: touched.has("merchant") ? local.merchant : server.merchant,
    spendDate: touched.has("spendDate") ? local.spendDate : server.spendDate,
    description: touched.has("description") ? local.description : server.description,
    people: touched.has("people") ? local.people : server.people,
    split: keepLines ? local.split : server.split,
    lines: keepLines ? local.lines : applyChoices(server.lines, local.lines[0], touched),
    foreign: keepLines || touched.has("foreign") ? local.foreign : server.foreign,
  };
}

function applyChoices(
  lines: LineValues[],
  choice: LineValues | undefined,
  touched: ReadonlySet<TouchedField>,
): LineValues[] {
  if (!choice || (!touched.has("category") && !touched.has("vatRate"))) return lines;
  return lines.map((line) => ({
    ...line,
    categoryId: touched.has("category") ? choice.categoryId : line.categoryId,
    vatRate: touched.has("vatRate") ? choice.vatRate : line.vatRate,
  }));
}

/**
 * A saved expense as the form edits it. An empty receipt starts as one blank line dated today; one
 * whose reading found no date leaves it to the person.
 */
export function valuesOf(expense: SavedExpense, today = "", companyCurrency = ""): ExpenseValues {
  const foreignWithoutRate = foreignDraftOf(expense, companyCurrency);
  const lines = linesOf(expense, foreignWithoutRate);
  const wasRead = !!expense.filledFromReceipt?.length || expense.receiptReadFoundNothing;
  return {
    merchant: expense.merchant ?? "",
    spendDate: expense.spendDate ?? (wasRead ? "" : today),
    description: expense.description ?? "",
    people: String(expense.people),
    split: lines.length > 1,
    savedVat: expense.vat ?? null,
    foreign: expense.foreign
      ? {
          currency: expense.foreign.currency,
          source: expense.foreign.source,
          rate: shownRate(expense.foreign.rate),
          charged: expense.total ? moneyAmountText(expense.total) : "",
        }
      : foreignWithoutRate,
    lines,
  };
}

/** A receipt in another currency, with no stored rate, opens the foreign fields on its lines or its total. */
function foreignDraftOf(expense: SavedExpense, companyCurrency: string): ForeignDraft | null {
  if (expense.unconverted) return ecbDraft(expense.unconverted.currency);
  const receipt = expense.receiptTotal;
  if (!receipt || !companyCurrency || receipt.currency === companyCurrency || expense.foreign) {
    return null;
  }
  if (expense.lines.length > 0 || expense.total) return null;
  return ecbDraft(receipt.currency);
}

/** A foreign amount at the bank's rate, with nothing typed over it. */
export function ecbDraft(currency: string): ForeignDraft {
  return { currency, source: "ECB_DAILY", rate: "", charged: "" };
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
  // Undoing a split or a typed amount must not block a pending receipt.
  if (touched.has("lines") && !baseline.split && !local.split) {
    touched = new Set(touchedFields(baseline, local));
  }
  const values = valuesAfterRefetch(local, touched, server);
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

function sameValues(left: ExpenseValues, right: ExpenseValues): boolean {
  return JSON.stringify(left) === JSON.stringify(right);
}

function linesOf(expense: SavedExpense, foreignWithoutRate: ForeignDraft | null): LineValues[] {
  const lines =
    expense.unconverted?.lines ??
    expense.lines.map((line) => ({ ...line, original: line.original ?? line.amount }));
  if (lines.length === 0) {
    const receipt = foreignWithoutRate ? expense.receiptTotal : null;
    return [receipt ? { ...NEW_LINE, amount: moneyAmountText(receipt) } : NEW_LINE];
  }
  return lines.map((line) => ({
    categoryId: line.category?.id ?? "",
    description: line.description ?? "",
    amount: moneyAmountText(line.original),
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
