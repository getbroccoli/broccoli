import type { Tx } from "@getbroccoli/sdk/db";
import type { PortRecord, RecordType, RecordTypeRegistry } from "@getbroccoli/sdk/records";
import type { SecurityContext } from "@getbroccoli/sdk/security";
import { expect, it } from "vitest";

import { formulaFieldRefusal, withFormulaFields } from "./withFormulaFields";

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

it("reads a formula from a record added in the same transaction", async () => {
  const adding = {} as Tx;
  const asset: PortRecord = { id: "asset", title: "Asset", values: { model: "model" } };
  const model: PortRecord = { id: "model", title: "Model", values: { category: "Laptop" } };
  const filled = withFormulaFields({
    asset: {
      port: {
        fields: [
          { name: "model", label: "Model", kind: "link", to: "model" },
          { name: "category", label: "Category", kind: "text", formula: "model.category" },
        ],
        read: () => Promise.resolve(new Map([["asset", asset]])),
      },
    },
    model: {
      port: {
        fields: [],
        read: (_ctx: SecurityContext, _ids: readonly string[], tx?: Tx) =>
          Promise.resolve(new Map(tx === adding ? [["model", model]] : [])),
      },
    },
  } as unknown as RecordTypeRegistry);

  const found = await filled["asset" as RecordType]!.port!.read(
    {} as SecurityContext,
    ["asset"],
    adding,
  );

  expect(found.get("asset")?.values.category).toBe("Laptop");
});
