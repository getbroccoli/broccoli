import { comparable } from "./importCells";
import type { ImportColumn, ImportColumns, ImportField } from "./recordImport";

/** The column beside a money field's that names its currency, headed as an export heads it. */
export function currencyColumnOf(field: ImportField): ImportField {
  return {
    name: `${field.name}.currency`,
    label: `${field.label} currency`,
    kind: "text",
    currencyOf: field.name,
  };
}

/**
 * The mapping with each mapped amount's currency column, found by its header. A column whose header
 * another field spells, or that holds the amount itself, stays as it is.
 */
export function withCurrencyColumns(
  mapping: ImportColumns,
  columns: readonly ImportColumn[],
  fields: readonly ImportField[],
): ImportColumns {
  const currencies = fields.filter(({ currencyOf }) => currencyOf);
  const others = fields.filter(({ currencyOf }) => !currencyOf);
  const spelled = new Set(others.map(({ label, name }) => headerColumn(columns, [label, name])));
  const result: Record<string, number> = { ...mapping };
  for (const { name, label, currencyOf } of currencies) {
    const names = currencies.length === 1 ? [label, name, "currency"] : [label, name];
    const column = headerColumn(columns, names);
    const amount = result[currencyOf!];
    if (column === -1 || spelled.has(column) || amount === undefined || amount === column) continue;
    const claimed = Object.keys(result).find((field) => result[field] === column);
    if (claimed) delete result[claimed];
    result[name] = column;
  }
  return result;
}

/** The first column whose header spells one of the names, or -1. */
export function headerColumn(columns: readonly ImportColumn[], names: readonly string[]): number {
  const wanted = new Set(names.map(comparable));
  return columns.findIndex(({ header }) => wanted.has(comparable(header)));
}
