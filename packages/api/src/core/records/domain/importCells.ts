import { moneyJson, parseCurrencyCode, parseMoneyAmount } from "@getbroccoli/sdk/money";
import type { FieldDescription } from "@getbroccoli/sdk/records";

import { matchKey } from "./importMatches";
import type { ImportField, ImportProblemCode } from "./recordImport";

/** A cell's value, why it has none, or the title of the new linked record it names. */
export type CellReading =
  { value: unknown } | { problem: ImportProblemCode } | { newTitle: string };

/** A field no column holds: a choice's default, nothing for a required field, else left out. */
export function unmappedValue(field: FieldDescription): CellReading | undefined {
  if (field.kind === "choice" && field.default !== undefined) return { value: field.default };
  return field.required ? { value: null } : undefined;
}

/**
 * A filled or empty cell of any field but a date, which `readDate` reads with its column. An amount
 * comes with its currency column's cell.
 */
export function readCell(
  field: ImportField,
  text: string,
  companyCurrency: string,
  found: ReadonlyMap<string, readonly string[]> | undefined,
  currencyCell = "",
): CellReading {
  if (field.kind === "boolean") return readFlag(text);
  if (text === "") return { value: field.kind === "choice" ? (field.default ?? null) : null };
  switch (field.kind) {
    case "choice":
      return readChoice(field, text);
    case "number":
      return readNumber(text);
    case "money":
      return readMoney(field, text, currencyCell, companyCurrency);
    case "link":
    case "person":
      return readMatch(field, text, found);
    default:
      return { value: text };
  }
}

/** A date cell, given the date its column read it as. */
export function readDate(text: string, date: string | null): CellReading {
  if (text === "") return { value: null };
  return date === null ? { problem: "INVALID_DATE" } : { value: date };
}

/** Text compared without case, spaces or punctuation, as a header or a choice is. */
export function comparable(text: string): string {
  return text.toLowerCase().replace(/[^\p{L}\p{N}]/gu, "");
}

/** The currencies a symbol names, whatever the field's own. */
const SYMBOL_CURRENCIES: Readonly<Record<string, string>> = { "£": "GBP", "€": "EUR" };

/** What stands in an amount besides its digits and separators, such as `EUR`, `£` or `US$`. */
const AMOUNT_MARKS = /[^\d\s.,'’-]+/g;

/** One number with its marks around it: sign, whole part, with thousands apart or not, and decimals. */
const AMOUNT = /^[^\d.,'’-]*(-?)[^\d.,'’-]*(\d{1,3}(?:[,'’\s]\d{3})+|\d*)(\.\d*)?[^\d.,'’-]*$/;

const TRUE_WORDS = new Set(["yes", "y", "true", "1", "x"]);
const FALSE_WORDS = new Set(["no", "n", "false", "0"]);

/** The one record or person the text names; a link may name a new record instead. */
function readMatch(
  field: ImportField,
  text: string,
  found: ReadonlyMap<string, readonly string[]> | undefined,
): CellReading {
  const ids = found?.get(matchKey(field, text)) ?? [];
  if (ids.length === 1) return { value: ids[0] };
  if (ids.length > 1) return { problem: "LINKED_RECORD_AMBIGUOUS" };
  if (field.kind === "person") return { problem: "PERSON_NOT_FOUND" };
  return field.createsMissing ? { newTitle: text } : { problem: "LINKED_RECORD_NOT_FOUND" };
}

function readFlag(text: string): CellReading {
  const word = text.toLowerCase();
  if (word === "" || FALSE_WORDS.has(word)) return { value: false };
  return TRUE_WORDS.has(word) ? { value: true } : { problem: "INVALID_FLAG" };
}

function readChoice(field: FieldDescription, text: string): CellReading {
  const wanted = comparable(text);
  const options = (field.options ?? []).filter(({ active }) => active !== false);
  // A renamed option keeps its id, which may be the label another option has now.
  const option =
    options.find(({ label }) => comparable(label) === wanted) ??
    options.find(({ id }) => comparable(id) === wanted);
  return option ? { value: option.id } : { problem: "UNKNOWN_OPTION" };
}

/** A number; a currency shown beside it, as in `£12.50`, is not part of it. */
function readNumber(text: string): CellReading {
  const marks = text.match(AMOUNT_MARKS) ?? [];
  const hasCurrency = marks.some((mark) => /\p{Sc}/u.test(mark) || codeOfMark(mark) !== null);
  const plain =
    hasCurrency && marks.length === 1 ? plainAmount(text) : withoutThousandsCommas(text);
  const number = plain ? Number(plain) : Number.NaN;
  return Number.isFinite(number) ? { value: number } : { problem: "INVALID_NUMBER" };
}

/**
 * An amount in the field's currency, or in the one its cell or its currency column's cell names,
 * such as `12.50 EUR` or `£12.50`.
 */
function readMoney(
  field: FieldDescription,
  text: string,
  currencyCell: string,
  companyCurrency: string,
): CellReading {
  const fieldCurrency =
    field.currency === undefined || field.currency === "company" ? companyCurrency : field.currency;
  const marks = [...(text.match(AMOUNT_MARKS) ?? []), ...(currencyCell ? [currencyCell] : [])];
  const code = marks.map(codeOfMark).find((found) => found !== null);
  const named = new Set<string>();
  for (const mark of marks) {
    const currency = currencyOfMark(mark, code ?? fieldCurrency);
    if (currency) named.add(currency);
    else return { problem: /\p{Sc}/u.test(mark) ? "INVALID_CURRENCY" : "INVALID_MONEY" };
  }
  const [currency = fieldCurrency, other] = named;
  if (other || (currency !== fieldCurrency && field.currency !== undefined)) {
    return { problem: "INVALID_CURRENCY" };
  }
  const money = parseMoneyAmount(plainAmount(text), currency);
  return money ? { value: moneyJson(money) } : { problem: "INVALID_MONEY" };
}

/** An amount's digits without its marks and thousands separators; empty when it is not one number. */
function plainAmount(text: string): string {
  const [, sign = "", whole = "", decimals = ""] = AMOUNT.exec(text) ?? [];
  return sign + whole.replace(/\D/g, "") + decimals;
}

function codeOfMark(mark: string): string | null {
  return parseCurrencyCode(mark.toUpperCase());
}

/** The currency a mark names. Many share a symbol such as `$`, so it names the expected one or none. */
function currencyOfMark(mark: string, expected: string): string | null {
  const named = codeOfMark(mark) ?? SYMBOL_CURRENCIES[mark];
  if (named) return named;
  const symbols = (["narrowSymbol", "symbol"] as const).map(
    (currencyDisplay) =>
      new Intl.NumberFormat("en-GB", {
        style: "currency",
        currency: expected,
        currencyDisplay,
      })
        .formatToParts(0)
        .find(({ type }) => type === "currency")?.value,
  );
  return symbols.includes(mark) ? expected : null;
}

/** The text without thousands commas; null when a comma is not one, as in the decimal `12,50`. */
function withoutThousandsCommas(text: string): string | null {
  return /,(?!\d{3}(?!\d))/.test(text) ? null : text.replaceAll(",", "");
}
