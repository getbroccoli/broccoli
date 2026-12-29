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
const model: FieldDescription = { name: "model", label: "Model", kind: "link", to: "acme.Model" };
const holder: FieldDescription = { name: "holder", label: "Holder", kind: "person" };
const manufacturer = {
  name: "model.manufacturer",
  label: "Model manufacturer",
  kind: "text" as const,
  ofNewRecord: { link: "model", field: "manufacturer" },
};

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

  it("matches a new linked record's field by its own name, unless a field of the row has it", () => {
    const columns = ["Model", "Manufacturer"].map((header) => ({ header, samples: [] }));
    const own: FieldDescription = { name: "manufacturer", label: "Manufacturer", kind: "text" };

    expect(columnsByHeader(columns, [model, manufacturer])).toEqual({
      model: 0,
      "model.manufacturer": 1,
    });
    expect(columnsByHeader(columns, [model, manufacturer, own])).toEqual({
      model: 0,
      manufacturer: 1,
    });
  });

  it("leaves a column that fields of two new linked records could take", () => {
    const supplier = {
      ...manufacturer,
      name: "part.manufacturer",
      label: "Part manufacturer",
      ofNewRecord: { link: "part", field: "manufacturer" },
    };

    expect(
      columnsByHeader([{ header: "Manufacturer", samples: [] }], [manufacturer, supplier]),
    ).toEqual({});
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
        [],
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
        [],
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
      newRecords: [],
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

  it.each([
    ["£1,234.5", 1234.5],
    ["-£20", -20],
    ["12 EUR", 12],
  ])("reads the number field's cell %s without its currency", (cell, points) => {
    const [row] = review([["I-1", cell]], { reference: 0, points: 1 });

    expect(row!.values.points).toBe(points);
  });

  it.each(["£", "1£2", "12 kg"])("refuses %s as a number", (cell) => {
    const [row] = review([["I-1", cell]], { reference: 0, points: 1 });

    expect(row!.problems).toEqual([{ field: "points", code: "INVALID_NUMBER", text: cell }]);
  });

  it("refuses a decimal comma rather than reading it as thousands", () => {
    const [row] = review([["I-1", "12,5", "12,50"]], { reference: 0, points: 1, cost: 2 });

    expect(row!.problems).toEqual([
      { field: "points", code: "INVALID_NUMBER", text: "12,5" },
      { field: "cost", code: "INVALID_MONEY", text: "12,50" },
    ]);
  });

  it("matches a choice's label before another option's id", () => {
    const type: FieldDescription = {
      name: "type",
      label: "Type",
      kind: "choice",
      options: [
        { id: "laptop", label: "Old laptop" },
        { id: "laptop2", label: "Laptop" },
      ],
    };

    const [row] = reviewImportRows([["Laptop"]], { type: 0 }, [type], "GBP");

    expect(row!.values).toEqual({ type: "laptop2" });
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

  it("fills a link with the record whose title is the cell's exact text", () => {
    const matches = { model: new Map([["Dell XPS 15", ["model-1"]]]) };

    const [row] = reviewImportRows([["Dell XPS 15"]], { model: 0 }, [model], "GBP", matches);

    expect(row!.values).toEqual({ model: "model-1" });
    expect(row!.problems).toEqual([]);
  });

  it("reports a link cell no title matches, or one two records share", () => {
    const matches = { model: new Map([["Dell XPS 15", ["model-1", "model-2"]]]) };

    const rows = reviewImportRows(
      [["dell xps 15"], ["Dell XPS 15"]],
      { model: 0 },
      [model],
      "GBP",
      matches,
    );

    expect(rows.map(({ problems }) => problems)).toEqual([
      [{ field: "model", code: "LINKED_RECORD_NOT_FOUND", text: "dell xps 15" }],
      [{ field: "model", code: "LINKED_RECORD_AMBIGUOUS", text: "Dell XPS 15" }],
    ]);
  });

  it("fills a person with the employee whose work email the cell holds, ignoring case", () => {
    const matches = { holder: new Map([["sam@acme.test", ["employee-1"]]]) };

    const rows = reviewImportRows(
      [["Sam@Acme.test"], ["nobody@acme.test"]],
      { holder: 0 },
      [holder],
      "GBP",
      matches,
    );

    expect(rows[0]!.values).toEqual({ holder: "employee-1" });
    expect(rows[1]!.problems).toEqual([
      { field: "holder", code: "PERSON_NOT_FOUND", text: "nobody@acme.test" },
    ]);
  });

  it("names a missing linked record as new when its link creates missing records, with its own columns", () => {
    const fields = [{ ...model, createsMissing: true }, manufacturer];

    const [row] = reviewImportRows(
      [["MacBook Pro 14", "Apple"]],
      { model: 0, "model.manufacturer": 1 },
      fields,
      "GBP",
      { model: new Map() },
    );

    expect(row).toEqual({
      row: 2,
      values: {},
      problems: [],
      newRecords: [{ field: "model", title: "MacBook Pro 14", values: { manufacturer: "Apple" } }],
    });
  });

  it("skips rows without any value", () => {
    expect(review([["I-1"], ["", " "], ["I-3"]], { reference: 0 }).map(({ row }) => row)).toEqual([
      2, 4,
    ]);
  });
});
