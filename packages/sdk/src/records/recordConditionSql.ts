import type { SQL } from "drizzle-orm";

import { and, containsPattern, eq, gte, ilike, inArray, isNotNull, isNull, lte, sql } from "../db";

import type { FieldKind, RecordCondition } from "./recordTypeRegistration";

/** A field's value as filters and cursors compare it: a number as numeric, a custom boolean cast from its JSON text. */
export function valueExpression({ kind, expression }: { kind?: FieldKind; expression: SQL }): SQL {
  return kind === "number" ? sql`(${expression})::numeric` : expression;
}

/** Applies a parsed record condition to a stored field's SQL value. */
export function recordConditionSql(
  expression: SQL,
  kind: FieldKind | undefined,
  condition: RecordCondition,
): SQL | undefined {
  if ("contains" in condition) return ilike(expression, containsPattern(condition.contains));
  if ("isEmpty" in condition) {
    return condition.isEmpty ? isNull(expression) : isNotNull(expression);
  }
  const value = valueExpression({ expression, kind });
  if ("equals" in condition) return eq(value, condition.equals);
  if ("in" in condition) return inArray(value, [...condition.in]);
  if ("notIn" in condition) {
    if (condition.notIn.length === 0) return sql`true`;
    return sql`(${value} is null or not (${inArray(value, [...condition.notIn])}))`;
  }
  return and(
    condition.from === null ? undefined : gte(value, condition.from),
    condition.to === null ? undefined : lte(value, condition.to),
  );
}
