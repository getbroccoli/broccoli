import type { FilterChip } from "@getbroccoli/web-sdk/ui";
import { expect, it } from "vitest";

import { documentFilterOf, matchesLabels } from "./documentFilter";

const chip = (field: string, operator: FilterChip["operator"], value: unknown = null) => ({
  field,
  operator,
  value,
});

it("adds up the labels of two chips and leaves out a chip without a value", () => {
  const filter = documentFilterOf([
    chip("labels", "isAnyOf", ["probation"]),
    chip("labels", "isAnyOf", ["signed"]),
    chip("category", "isAnyOf", []),
  ]);

  expect(filter).toEqual({ labelIds: ["probation", "signed"] });
});

it("matches no document when the category is empty, as every document has one", () => {
  expect(documentFilterOf([chip("category", "isEmpty")])).toEqual({ categories: [] });
});

it.each([
  { filter: chip("labels", "isAnyOf", ["probation"]), matched: ["labelled"] },
  { filter: chip("labels", "notAnyOf", ["probation"]), matched: ["unlabelled"] },
  { filter: chip("labels", "isEmpty"), matched: ["unlabelled"] },
  { filter: chip("labels", "isNotEmpty"), matched: ["labelled"] },
])("keeps the documents whose labels match $filter.operator", ({ filter, matched }) => {
  const documents = [
    { name: "labelled", labels: [{ id: "probation" }] },
    { name: "unlabelled", labels: [] },
  ];

  const kept = documents.filter((document) => matchesLabels(document, documentFilterOf([filter])));

  expect(kept.map(({ name }) => name)).toEqual(matched);
});
