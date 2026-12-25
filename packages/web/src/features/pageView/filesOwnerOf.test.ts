import { expect, it } from "vitest";

import { filesOwnerOf } from "./filesOwnerOf";

const LAPTOP = { recordType: "asset", recordId: "laptop-7" };
const FIELDS = [
  { name: "notes", formula: null, to: null },
  { name: "model", formula: null, to: "model" },
  { name: "instructions", formula: "model.instructions", to: null },
];

it("finds the files of a record's own text on the record", () => {
  expect(filesOwnerOf(LAPTOP, "notes", FIELDS, { model: "thinkpad" })).toEqual(LAPTOP);
});

it("finds the files of text read from a linked record on that record", () => {
  expect(filesOwnerOf(LAPTOP, "instructions", FIELDS, { model: "thinkpad" })).toEqual({
    recordType: "model",
    recordId: "thinkpad",
  });
});
