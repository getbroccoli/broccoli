import { expect, it } from "vitest";
import { z } from "zod";

import { fieldErrorsOf } from "./pageActionFieldErrors";

const ITEM_ID = "7d3f0f6e-3c2b-4b8a-9e3e-2f1d6c0a9b11";

/** One field per save, as a module's page action takes it. */
const ONE_FIELD = z.union([
  z.strictObject({ itemId: z.uuid(), done: z.boolean() }),
  z.strictObject({ itemId: z.uuid(), status: z.enum(["planned", "active"]) }),
]);

it("names the field of a flat object's refused value", () => {
  const issues = issuesOf(z.strictObject({ name: z.string().min(1) }), { name: "" });

  expect(fieldErrorsOf(issues)).toEqual([{ field: "name", code: "too_small" }]);
});

it("carries the message the module wrote for the refused value", () => {
  const issues = issuesOf(z.strictObject({ name: z.string().max(3, "Keep it short.") }), {
    name: "long",
  });

  expect(fieldErrorsOf(issues)).toEqual([
    { field: "name", code: "too_big", message: "Keep it short." },
  ]);
});

it("names the field inside the one union branch whose keys match", () => {
  const issues = issuesOf(ONE_FIELD, { itemId: ITEM_ID, status: "" });

  expect(fieldErrorsOf(issues)).toEqual([{ field: "status", code: "invalid_value" }]);
});

it.each([
  ["no branch", { itemId: ITEM_ID, colour: "red" }],
  ["several branches", { itemId: ITEM_ID }],
])("names valuesJson when %s match", (_, values) => {
  const issues = issuesOf(ONE_FIELD, values);

  expect(fieldErrorsOf(issues)).toEqual([{ field: "valuesJson", code: "invalid_union" }]);
});

it("names a nested path with dots", () => {
  const issues = issuesOf(z.strictObject({ item: ONE_FIELD }), {
    item: { itemId: ITEM_ID, status: "" },
  });

  expect(fieldErrorsOf(issues)).toEqual([{ field: "item.status", code: "invalid_value" }]);
});

function issuesOf(schema: z.ZodType, values: unknown) {
  return schema.safeParse(values, { error: () => "" }).error?.issues ?? [];
}
