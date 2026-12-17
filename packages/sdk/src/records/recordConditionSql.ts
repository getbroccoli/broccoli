import type { SQL } from "drizzle-orm";

import { and, containsPattern, eq, gte, ilike, inArray, isNotNull, isNull, lte, sql } from "../db";
import { parseMoney } from "../money";

import type { FieldKind, RecordCondition } from "./recordTypeRegistration";

/** A field's value as filters and cursors compare it: a number as numeric, money as bigint, a custom boolean cast from its JSON text. */
export function valueExpression({ kind, expression }: { kind?: FieldKind; expression: SQL }): SQL {
  if (kind === "number") return sql`(${expression})::numeric`;
  if (kind === "money") return sql`(${expression})::bigint`;
  return expression;
}

/** Applies a parsed record condition to a stored field's SQL value; money conditions also need the currency column. */
export function recordConditionSql(
  expression: SQL,
  kind: FieldKind | undefined,
  condition: RecordCondition,
  currencyExpression?: SQL,
): SQL | undefined {
  if (kind === "money")
    return moneyConditionSql(valueExpression({ expression, kind }), currencyExpression, condition);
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

function moneyConditionSql(
  expression: SQL,
  currencyExpression: SQL | undefined,
  condition: RecordCondition,
): SQL | undefined {
  if (!currencyExpression) throw new Error("Money conditions need the currency column.");
  if ("contains" in condition) throw new Error("Money conditions cannot contain text.");
  if ("isEmpty" in condition) {
    return condition.isEmpty ? isNull(expression) : isNotNull(expression);
  }
  if ("equals" in condition) {
    const { currency, minor } = moneyValueOf(condition.equals);
    return and(eq(currencyExpression, currency), eq(expression, minor.toString()));
  }
  if ("in" in condition || "notIn" in condition) {
    const values = ("in" in condition ? condition.in : condition.notIn).map(moneyValueOf);
    const [first] = values;
    if (!first) return "in" in condition ? sql`false` : sql`true`;
    if (values.some(({ currency }) => currency !== first.currency)) {
      throw new Error("Money membership values must use the same currency.");
    }
    const any = and(
      eq(currencyExpression, first.currency),
      inArray(
        expression,
        values.map(({ minor }) => minor.toString()),
      ),
    );
    return "in" in condition ? any : sql`(${expression} is null or not (${any}))`;
  }
  const from = condition.from === null ? null : moneyValueOf(condition.from);
  const to = condition.to === null ? null : moneyValueOf(condition.to);
  if (from && to && from.currency !== to.currency) {
    throw new Error("Money range bounds must use the same currency.");
  }
  const currency = (from ?? to)?.currency;
  if (!currency) return undefined;
  return and(
    eq(currencyExpression, currency),
    from ? gte(expression, from.minor.toString()) : undefined,
    to ? lte(expression, to.minor.toString()) : undefined,
  );
}

function moneyValueOf(value: unknown) {
  const money = parseMoney(value);
  if (!money) throw new Error("Money conditions need a valid money value.");
  return money;
}
