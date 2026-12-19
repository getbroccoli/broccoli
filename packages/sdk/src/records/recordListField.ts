import type { SQL } from "drizzle-orm";
import type { AnyPgColumn, PgTable } from "drizzle-orm/pg-core";

import { invalidInput } from "../applicationError";
import { sql } from "../db";
import type { RecordListSource } from "./listRecords";
import type { FieldDescription, FieldKind } from "./recordTypeRegistration";

/** A field a filter or the order names: its kind, when a source describes one, and the expression of its values. */
export type FieldValue =
  | { kind: "money"; expression: SQL; currencyExpression: SQL }
  | {
      kind?: Exclude<FieldKind, "money">;
      expression: SQL;
      isCustom: boolean;
      /** A choice's options in the order they show, with their stored position when they have one. */
      options?: readonly { id: string; position?: number }[];
    };

export function fieldValueOf<Table extends PgTable>(
  source: RecordListSource<Table>,
  customFields: readonly FieldDescription[],
  name: string,
): FieldValue | undefined {
  const { fields, customFields: customColumn } = source;
  const { columns, money, expressions } = "storage" in source ? source.storage : source;
  const kind = fields.find((field) => field.name === name)?.kind;
  const expression =
    expressions && Object.hasOwn(expressions, name) ? expressions[name] : undefined;
  if (expression && kind !== "money") return { kind, expression, isCustom: false };
  const pair = money && Object.hasOwn(money, name) ? money[name] : undefined;
  if (kind === "money") {
    if (!pair?.minor || !pair?.currency) {
      throw new Error(`Money field ${name} needs both a minor and a currency column.`);
    }
    return {
      kind,
      expression: sql`${pair.minor}`,
      currencyExpression: sql`${pair.currency}`,
    };
  }
  if (pair) throw new Error(`Field ${name} has money columns but no money kind.`);
  const column = Object.hasOwn(columns, name) ? columns[name] : undefined;
  if (column) {
    return { kind, expression: sql`${column}`, isCustom: false };
  }
  const custom = customFields.find((field) => field.name === name);
  if (!custom || !customColumn) return undefined;
  if (custom.kind === "money") throw new Error(`Custom field ${name} cannot be money.`);
  // The JSONB path holds every custom value as text, cast to what its kind compares.
  const text = sql`${customColumn}->>${name}`;
  return {
    kind: custom.kind,
    expression: custom.kind === "boolean" ? sql`(${text})::boolean` : text,
    isCustom: true,
    ...(custom.options && { options: custom.options }),
  };
}

/**
 * The refusal of a field a filter or the order names that the source has no column for: a custom
 * field `args.customFields` offers, and the source has no custom column for, is invalid input;
 * any other field is the port's own error.
 */
export function missingFieldError(
  source: { customFields?: AnyPgColumn },
  customFields: readonly FieldDescription[],
  name: string,
  argument: "filter" | "order",
): Error {
  if (source.customFields || !customFields.some((field) => field.name === name)) {
    return argument === "order"
      ? new Error(`Field ${name} cannot be sorted.`)
      : new Error(`Field ${name} has no column to filter by.`);
  }
  return argument === "order"
    ? invalidInput([{ field: `order.${name}`, code: "not_sortable" }])
    : invalidInput([{ field: `filter.${name}`, code: "not_filterable" }]);
}
