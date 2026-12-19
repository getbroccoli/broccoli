import type { FieldDescription } from "@getbroccoli/sdk/records";
import { describe, expect, it } from "vitest";

import {
  columnsByHeader,
  importColumnsOf,
  importQuestions,
  readImportAnswers,
  reviewImportRows,
} from "./recordImport";

const reference: FieldDescription = { name: "reference", label: "Reference", kind: "text" };
const status: FieldDescription = {
  name: "status",
  label: "Status",
  kind: "choice",
  required: true,
  default: "planned",
  options: [
    { id: "planned", label: "Planned" },
    { id: "active", label: "In progress" },
  ],
};
const points: FieldDescription = { name: "points", label: "Points", kind: "number" };
const cost: FieldDescription = { name: "cost", label: "Cost", kind: "money", currency: "company" };
const date: FieldDescription = { name: "date", label: "Due date", kind: "date" };
const flag: FieldDescription = { name: "urgent", label: "Urgent", kind: "boolean" };
const fields = [reference, status, points, cost, date, flag];

describe("importColumnsOf", () => {
  it("reads the first row as headers and a few cells below as samples", () => {
    const columns = importColumnsOf([["Ref", "Points"], ["I-1", "3"], ["I-2"]]);

    expect(columns).toEqual([
      { header: "Ref", samples: ["I-1", "I-2"] },
      { header: "Points", samples: ["3", ""] },
    ]);
  });
});

describe("columnsByHeader", () => {
  it("matches headers to field labels or names, ignoring case, spaces and punctuation", () => {
    const columns = [" reference ", "Due-Date", "Comment", "POINTS"].map((header) => ({
      header,
      samples: [],
    }));

    expect(columnsByHeader(columns, fields)).toEqual({ reference: 0, date: 1, points: 3 });
  });

  it("gives a field only the first column whose header matches it", () => {
    const columns = ["Status", "status"].map((header) => ({ header, samples: [] }));

    expect(columnsByHeader(columns, fields)).toEqual({ status: 0 });
  });
});

describe("importQuestions", () => {
  it("asks per field which column holds it, sending headers unmasked and cells as samples", () => {
    const { state, questions } = importQuestions(
      [
        { header: "Ref", samples: ["I-1"] },
        { header: "State", samples: ["Planned"] },
      ],
      [reference, status],
    );

    expect(state).toEqual({
      headers: { A: "Ref", B: "State" },
      samples: { A: ["I-1"], B: ["Planned"] },
    });
    expect(Object.keys(questions)).toEqual(["reference", "status"]);
    expect(questions.status!.options).toEqual({ A: "Column A", B: "Column B", none: "No column" });
    expect(questions.status!.instructions).toContain("Planned, In progress");
  });

  it("cuts long headers and samples to 100 characters", () => {
    const long = "x".repeat(500);

    const { state } = importQuestions([{ header: long, samples: [long] }], [reference]);

    expect(state).toEqual({ headers: { A: "x".repeat(100) }, samples: { A: ["x".repeat(100)] } });
  });
});

describe("readImportAnswers", () => {
  it("maps each answered field to its column and leaves out unanswered and none", () => {
    expect(
      readImportAnswers(
        {
          reference: { choice: "B", confidence: 0.9 },
          status: { choice: "none", confidence: 0.9 },
          points: null,
        },
        [reference, status, points],
      ),
    ).toEqual({ reference: 1 });
  });

  it("gives a column claimed by two fields to the more confident answer", () => {
    expect(
      readImportAnswers(
        {
          reference: { choice: "A", confidence: 0.6 },
          points: { choice: "A", confidence: 0.8 },
        },
        [reference, points],
      ),
    ).toEqual({ points: 0 });
  });
});

describe("reviewImportRows", () => {
  const review = (rows: string[][], columns: Record<string, number>) =>
    reviewImportRows(rows, columns, fields, "GBP");

  it("reads each kind's cell into the field's saved value, numbering rows as the sheet does", () => {
    const [row] = review([["I-1", "in progress", "1,200", "£1,234.50", "31/12/2026", "Yes"]], {
      reference: 0,
      status: 1,
      points: 2,
      cost: 3,
      date: 4,
      urgent: 5,
    });

    expect(row).toEqual({
      row: 2,
      values: {
        reference: "I-1",
        status: "active",
        points: 1200,
        cost: { minor: "123450", currency: "GBP" },
        date: "2026-12-31",
        urgent: true,
      },
      problems: [],
    });
  });

  it("gives a blank choice its default, a blank flag false, and leaves other blanks empty", () => {
    const [row] = review([["I-1", "", "", "", "", ""]], {
      reference: 0,
      status: 1,
      points: 2,
      cost: 3,
      date: 4,
      urgent: 5,
    });

    expect(row!.values).toEqual({
      reference: "I-1",
      status: "planned",
      points: null,
      cost: null,
      date: null,
      urgent: false,
    });
    expect(row!.problems).toEqual([]);
  });

  it("leaves out fields no column holds, except a choice with a default", () => {
    const [row] = review([["I-1"]], { reference: 0 });

    expect(row!.values).toEqual({ reference: "I-1", status: "planned" });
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

  it("refuses a decimal comma rather than reading it as thousands", () => {
    const [row] = review([["I-1", "12,5", "12,50"]], { reference: 0, points: 1, cost: 2 });

    expect(row!.problems).toEqual([
      { field: "points", code: "INVALID_NUMBER", text: "12,5" },
      { field: "cost", code: "INVALID_MONEY", text: "12,50" },
    ]);
  });

  it("reports each cell it cannot read with the cell's text", () => {
    const [row] = review([["I-1", "Shipped", "many", "12 EUR", "someday", "maybe"]], {
      reference: 0,
      status: 1,
      points: 2,
      cost: 3,
      date: 4,
      urgent: 5,
    });

    expect(row!.problems).toEqual([
      { field: "status", code: "UNKNOWN_OPTION", text: "Shipped" },
      { field: "points", code: "INVALID_NUMBER", text: "many" },
      { field: "cost", code: "INVALID_CURRENCY", text: "12 EUR" },
      { field: "date", code: "INVALID_DATE", text: "someday" },
      { field: "urgent", code: "INVALID_FLAG", text: "maybe" },
    ]);
  });

  it("reports a required field without a value, mapped or not", () => {
    const required = { ...reference, required: true };

    const [row] = reviewImportRows(
      [["", "3"]],
      { reference: 0, points: 1 },
      [required, points],
      "GBP",
    );

    expect(row!.problems).toEqual([
      { field: "reference", code: "REQUIRED_VALUE_MISSING", text: "" },
    ]);
  });

  it("skips rows without any value", () => {
    expect(review([["I-1"], ["", " "], ["I-3"]], { reference: 0 }).map(({ row }) => row)).toEqual([
      2, 4,
    ]);
  });
});
