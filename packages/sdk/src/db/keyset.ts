import { and, asc, desc, eq, gt, lt, or, type SQL, sql } from "drizzle-orm";
import { z } from "zod";

/** A cursor's text sort value: Postgres text cannot hold NUL, so a cursor with one is no cursor this API issued. */
export const keysetText = z.string().refine((value) => !value.includes("\0"));

/** One sort column of a keyset order. */
export interface KeysetColumn {
  expression: SQL;
  descending: boolean;
}

/** Sort columns ending with the id; only `keysetOrder` makes one. */
export type KeysetOrder = readonly KeysetColumn[] & { readonly __brand: "KeysetOrder" };

/** A keyset order: the sort columns, then the id, so every row has its own place. */
export function keysetOrder(sort: KeysetColumn[], id: SQL, descending: boolean): KeysetOrder {
  return [...sort, { expression: id, descending }] as unknown as KeysetOrder;
}

/**
 * A nullable sort column whose empty values come last in both directions: a null
 * flag sorted ascending, then the value with nulls replaced by `empty`, a value of
 * the column's type (text by default), because a cursor comparison with NULL is never true.
 */
export function nullsLast(value: SQL, descending: boolean, empty: SQL = sql`''`): KeysetColumn[] {
  return [
    { expression: sql`${value} is null`, descending: false },
    { expression: sql`coalesce(${value}, ${empty})`, descending },
  ];
}

/** `ORDER BY` for a keyset order. */
export function orderByKeyset(order: KeysetOrder): SQL[] {
  return order.map(({ expression, descending }) =>
    descending ? desc(expression) : asc(expression),
  );
}

/**
 * Rows after the row with `values` in a keyset order. Spelled out column by column
 * (`a > x or (a = x and b > y) …`) because the columns may sort in different directions.
 */
export function afterKeyset(order: KeysetOrder, values: readonly unknown[]): SQL {
  const branches = order.map(({ expression, descending }, index) => {
    const earlierEqual = order
      .slice(0, index)
      .map((earlier, earlierIndex) => eq(earlier.expression, values[earlierIndex]));
    const beyond = descending ? lt(expression, values[index]) : gt(expression, values[index]);
    return and(...earlierEqual, beyond);
  });
  return or(...branches)!;
}
