import type { FieldDescription } from "@getbroccoli/sdk/records";
import { describe, expect, it } from "vitest";

import { importCellTexts, newLinkedRecords, newRecordFields } from "./importMatches";

const model: FieldDescription = { name: "model", label: "Model", kind: "link", to: "acme.Model" };
const holder: FieldDescription = { name: "holder", label: "Holder", kind: "person" };
const notes: FieldDescription = { name: "notes", label: "Notes", kind: "text" };

describe("importCellTexts", () => {
  it("gathers each link and person field's distinct cell texts, a work email in lower case", () => {
    const rows = [
      [" Dell XPS 15 ", "Sam@Acme.test", "a"],
      ["Dell XPS 15", "sam@acme.test", "b"],
      ["", "ida@acme.test", "c"],
    ];

    const texts = importCellTexts(rows, { model: 0, holder: 1, notes: 2 }, [model, holder, notes]);

    expect(texts).toEqual([
      { field: model, texts: ["Dell XPS 15"] },
      { field: holder, texts: ["sam@acme.test", "ida@acme.test"] },
    ]);
  });
});

describe("newLinkedRecords", () => {
  it("lists each new linked record once, in any letter case, from rows without problems, with the first row's values", () => {
    const pump = { field: "model", title: "Pump", values: { maker: "Acme" } };
    const valve = { field: "model", title: "Valve", values: {} };
    const problem = { field: "notes", code: "INVALID_NUMBER" as const, text: "x" };

    const records = newLinkedRecords([
      { row: 2, values: {}, problems: [problem], newRecords: [valve] },
      { row: 3, values: {}, problems: [], newRecords: [pump] },
      { row: 4, values: {}, problems: [], newRecords: [{ ...pump, title: "PUMP", values: {} }] },
    ]);

    expect(records).toEqual([pump]);
  });
});

describe("newRecordFields", () => {
  it("adds a column for each extra field a new linked record's create takes and an import can fill", () => {
    const linked = {
      fields: [
        { name: "manufacturer", label: "Manufacturer", kind: "text" as const },
        { name: "notes", label: "Notes", kind: "text" as const },
        { name: "tags", label: "Tags", kind: "labels" as const },
      ],
      creates: ["name", "manufacturer", "tags"],
      extras: ["manufacturer", "notes", "tags"],
    };

    const fields = newRecordFields(model, linked);

    expect(fields).toEqual([
      {
        name: "model.manufacturer",
        label: "Model manufacturer",
        kind: "text",
        required: false,
        ofNewRecord: { link: "model", field: "manufacturer" },
      },
    ]);
  });
});
