import type { FieldDescription } from "@getbroccoli/sdk/records";
import { expect, it } from "vitest";

import { currencyColumnOf } from "./importCurrency";
import {
  columnsByHeader,
  importQuestions,
  readImportAnswers,
  reviewImportRows,
} from "./recordImport";

const reference: FieldDescription = { name: "reference", label: "Reference", kind: "text" };
const cost: FieldDescription = { name: "cost", label: "Cost", kind: "money", currency: "company" };
const costCurrency = currencyColumnOf(cost);
const sheetOf = (...headers: string[]) => headers.map((header) => ({ header, samples: [] }));

it("matches a currency column by its amount's label, or plain Currency beside a single amount", () => {
  const byHeader = (header: string, fields: FieldDescription[]) =>
    columnsByHeader(sheetOf("Cost", header), fields);
  const fee: FieldDescription = { name: "fee", label: "Fee", kind: "money" };

  expect(byHeader("Cost currency", [cost, costCurrency])).toEqual({ cost: 0, "cost.currency": 1 });
  expect(byHeader("Currency", [cost, costCurrency])).toEqual({ cost: 0, "cost.currency": 1 });
  expect(byHeader("Currency", [cost, costCurrency, fee, currencyColumnOf(fee)])).toEqual({
    cost: 0,
  });
});

it("asks nothing about a currency column and takes it by its header", () => {
  const columns = sheetOf("Price", "Cost currency");

  expect(Object.keys(importQuestions(columns, [cost, costCurrency]).questions)).toEqual(["cost"]);
  expect(
    readImportAnswers(
      { reference: { choice: "B", confidence: 0.9 }, cost: { choice: "A", confidence: 0.9 } },
      columns,
      [reference, cost, costCurrency],
    ),
  ).toEqual({ cost: 0, "cost.currency": 1 });
});

it("leaves a Currency column to the field of that name", () => {
  const currency: FieldDescription = { name: "custom", label: "Currency", kind: "text" };
  const columns = sheetOf("Cost", "Currency");
  const fields = [cost, costCurrency, currency];

  expect(columnsByHeader(columns, fields)).toEqual({ cost: 0, custom: 1 });
  expect(
    readImportAnswers(
      { cost: { choice: "A", confidence: 0.9 }, custom: { choice: "B", confidence: 0.9 } },
      columns,
      fields,
    ),
  ).toEqual({ cost: 0, custom: 1 });
});

it("keeps the amount in a column headed Currency when that is where it stands", () => {
  const answers = { cost: { choice: "B", confidence: 0.9 } };

  expect(readImportAnswers(answers, sheetOf("Name", "Currency"), [cost, costCurrency])).toEqual({
    cost: 1,
  });
});

it("suggests the currency column of an amount no header matched, for whoever picks the amount", () => {
  const fields = [cost, costCurrency];

  expect(columnsByHeader(sheetOf("Price", "Cost currency"), fields)).toEqual({
    "cost.currency": 1,
  });
});

it("reads a currency symbol as its currency and refuses one the field does not take", () => {
  const inEuros = (cell: string) => reviewImportRows([[cell]], { cost: 0 }, [cost], "EUR")[0]!;

  expect(inEuros("€12.50").values).toEqual({ cost: { minor: "1250", currency: "EUR" } });
  expect(inEuros("£12.50").problems).toEqual([
    { field: "cost", code: "INVALID_CURRENCY", text: "£12.50" },
  ]);
});

it("reads a dollar sign in the field's currency, as many currencies use it", () => {
  const [row] = reviewImportRows([["$40"]], { cost: 0 }, [cost], "CAD");

  expect(row!.values).toEqual({ cost: { minor: "4000", currency: "CAD" } });
});

it.for(["$12", "US$12", "¥100", "12 usd"])(
  "refuses %s for an amount in pounds as another currency",
  (cell) => {
    const [row] = reviewImportRows([[cell]], { cost: 0 }, [cost], "GBP");

    expect(row!.problems).toEqual([{ field: "cost", code: "INVALID_CURRENCY", text: cell }]);
  },
);

it.for(["100 kr", "(100.00)", "1000 pounds", "−100"])(
  "refuses %s, whose marks it cannot read, rather than dropping them",
  (cell) => {
    const [row] = reviewImportRows([[cell]], { cost: 0 }, [cost], "GBP");

    expect(row!.problems).toEqual([{ field: "cost", code: "INVALID_MONEY", text: cell }]);
  },
);

it.for(["12€50", "12 50", "£100 £20", "1 00", "12-50", "12.50-", ",500", "1,000,00"])(
  "refuses %s rather than joining its digits",
  (cell) => {
    const [row] = reviewImportRows([[cell]], { cost: 0 }, [cost], "EUR");

    expect(row!.values).toEqual({});
    expect(row!.problems).toHaveLength(1);
  },
);

it.for([
  { cell: "1 000 kr", currency: "SEK", minor: "100000" },
  { cell: "US$1,000", currency: "USD", minor: "100000" },
  { cell: "£12.50 GBP", currency: "GBP", minor: "1250" },
  { cell: "-£5", currency: "GBP", minor: "-500" },
  { cell: "£ -1,234,567.5", currency: "GBP", minor: "-123456750" },
  { cell: "CHF 1’000", currency: "CHF", minor: "100000" },
  { cell: "1000", currency: "JPY", minor: "1000" },
])("reads $cell in $currency", ({ cell, currency, minor }) => {
  const [row] = reviewImportRows([[cell]], { cost: 0 }, [cost], currency);

  expect(row!.values).toEqual({ cost: { minor, currency } });
});

it("reads an amount in the currency its own column names", () => {
  const anyCurrency: FieldDescription = { name: "cost", label: "Cost", kind: "money" };
  const inColumns = (field: FieldDescription, cells: string[]) =>
    reviewImportRows([cells], { cost: 0, "cost.currency": 1 }, [field, costCurrency], "GBP")[0];

  expect(inColumns(cost, ["1000.00", "GBP"])!.values).toEqual({
    cost: { minor: "100000", currency: "GBP" },
  });
  expect(inColumns(anyCurrency, ["1000.00", "EUR"])!.values).toEqual({
    cost: { minor: "100000", currency: "EUR" },
  });
  expect(inColumns(cost, ["1000.00", "EUR"])!.problems).toEqual([
    { field: "cost", code: "INVALID_CURRENCY", text: "1000.00 EUR" },
  ]);
  expect(inColumns(cost, ["", "GBP"])!.values).toEqual({ cost: null });
});

it.for(["200", "1.2", ",500"])(
  "refuses %s in the currency column rather than adding it to the amount",
  (currencyCell) => {
    const columns = { cost: 0, "cost.currency": 1 };
    const [row] = reviewImportRows([["12", currencyCell]], columns, [cost, costCurrency], "GBP");

    expect(row!.problems).toEqual([
      { field: "cost", code: "INVALID_MONEY", text: `12 ${currencyCell}` },
    ]);
  },
);

it("reads a dollar sign in the currency named beside it", () => {
  const anyCurrency: FieldDescription = { name: "cost", label: "Cost", kind: "money" };
  const [row] = reviewImportRows([["$12 USD"]], { cost: 0 }, [anyCurrency], "GBP");

  expect(row!.values).toEqual({ cost: { minor: "1200", currency: "USD" } });
});
