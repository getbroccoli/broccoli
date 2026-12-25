import type { RecordTypeRegistry } from "@getbroccoli/sdk/records";
import { expect, it } from "vitest";

import { formulaFieldRefusal } from "./withFormulaFields";

const registry = {
  example: {
    port: {
      fields: [
        { name: "model", label: "Model", kind: "link", to: "example" },
        { name: "category", label: "Category", kind: "text", formula: "model.category" },
      ],
    },
  },
} as unknown as RecordTypeRegistry;

it("refuses a field read from a linked record and names where to change it", () => {
  expect(formulaFieldRefusal(registry, "example", "category")).toMatchObject({
    code: "INVALID_INPUT",
    message: "Category comes from the linked Model. Change it there.",
    fieldErrors: [{ field: "category", code: "not_editable" }],
  });
});

it("accepts a field the record stores", () => {
  expect(formulaFieldRefusal(registry, "example", "model")).toBeUndefined();
});
