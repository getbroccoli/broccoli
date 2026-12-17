import { PgDialect } from "drizzle-orm/pg-core";
import { expect, it } from "vitest";

import { sql } from "../db";
import { recordConditionSql, type RecordCondition } from "./index";

it("refuses a money range with bounds in different currencies", () => {
  expect(() =>
    moneyCondition({
      field: "cost",
      from: { minor: "800", currency: "GBP" },
      to: { minor: "950", currency: "EUR" },
    }),
  ).toThrow(Error);
});

it.for([
  {
    name: "a fractional minor",
    condition: { field: "cost", equals: { minor: "1.5", currency: "GBP" } },
  },
  {
    name: "an unknown currency",
    condition: { field: "cost", equals: { minor: "100", currency: "ZZZ" } },
  },
  {
    name: "a minor above signed int64",
    condition: { field: "cost", equals: { minor: "9223372036854775808", currency: "GBP" } },
  },
  {
    name: "a minor below signed int64",
    condition: {
      field: "cost",
      from: { minor: "-9223372036854775809", currency: "GBP" },
      to: null,
    },
  },
] satisfies { name: string; condition: RecordCondition }[])(
  "refuses a money condition with $name",
  ({ condition }) => {
    expect(() => moneyCondition(condition)).toThrow(
      new Error("Money conditions need a valid money value."),
    );
  },
);

it.for([
  {
    name: "in membership list with a malformed operand",
    condition: { field: "cost", in: [gbp("100"), { minor: "1.5", currency: "GBP" }] },
  },
  {
    name: "notIn membership list with a malformed operand",
    condition: { field: "cost", notIn: [gbp("100"), { minor: "1.5", currency: "GBP" }] },
  },
] satisfies { name: string; condition: RecordCondition }[])(
  "refuses a money $name",
  ({ condition }) => {
    expect(() => moneyCondition(condition)).toThrow(
      new Error("Money conditions need a valid money value."),
    );
  },
);

it("builds a money range with exact int64 bounds bound as parameters", () => {
  const query = inspect({
    field: "cost",
    from: { minor: "-9223372036854775808", currency: "GBP" },
    to: { minor: "9223372036854775807", currency: "GBP" },
  });

  expect(query.sql).toBe(
    "(cost_currency = $1 and (cost_minor)::bigint >= $2 and (cost_minor)::bigint <= $3)",
  );
  expect(query.params).toEqual(["GBP", "-9223372036854775808", "9223372036854775807"]);
});

it("matches a money equality by its currency and minor pair as parameters", () => {
  const query = inspect({ field: "cost", equals: gbp("18640") });

  expect(query.sql).toBe("(cost_currency = $1 and (cost_minor)::bigint = $2)");
  expect(query.params).toEqual(["GBP", "18640"]);
});

it.for([
  {
    name: "in membership list mixing GBP and EUR",
    condition: { field: "cost", in: [gbp("800"), eur("950")] },
  },
  {
    name: "notIn membership list mixing GBP and EUR",
    condition: { field: "cost", notIn: [gbp("800"), eur("950")] },
  },
] satisfies { name: string; condition: RecordCondition }[])(
  "refuses a money $name",
  ({ condition }) => {
    expect(() => moneyCondition(condition)).toThrow(
      new Error("Money membership values must use the same currency."),
    );
  },
);

it("keeps an empty money inclusion list false and an empty exclusion list true", () => {
  const included = inspect({ field: "cost", in: [] });
  const excluded = inspect({ field: "cost", notIn: [] });

  expect(included.sql).toBe("false");
  expect(included.params).toEqual([]);
  expect(excluded.sql).toBe("true");
  expect(excluded.params).toEqual([]);
});

it("keeps null and other-currency costs in a money exclusion condition", () => {
  const query = inspect({ field: "cost", notIn: [gbp("900")] });

  expect(query.sql).toBe(
    "((cost_minor)::bigint is null or not ((cost_currency = $1 and (cost_minor)::bigint in ($2))))",
  );
  expect(query.params).toEqual(["GBP", "900"]);
});

function moneyCondition(condition: RecordCondition) {
  return recordConditionSql(sql`cost_minor`, "money", condition, sql`cost_currency`);
}

function inspect(condition: RecordCondition) {
  return new PgDialect().sqlToQuery(moneyCondition(condition)!);
}

function gbp(minor: string) {
  return { minor, currency: "GBP" };
}

function eur(minor: string) {
  return { minor, currency: "EUR" };
}
