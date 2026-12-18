import { expect, it } from "vitest";
import type { FieldError } from "@getbroccoli/sdk";

import { parseReceiptReadRequest } from "./receiptRead";

const ATTACHMENT_ID = "018dd238-f8b2-7000-8000-000000000001";

it("accepts a valid attachment id and category names", () => {
  const categoryNames = ["Meals", "Travel"];

  const parsed = parseReceiptReadRequest({ attachmentId: ATTACHMENT_ID, categoryNames });

  expect(parsed).toEqual({ attachmentId: ATTACHMENT_ID, categoryNames: ["Meals", "Travel"] });
  expect(parsed.categoryNames).not.toBe(categoryNames);
});

it("treats omitted category names as none", () => {
  expect(parseReceiptReadRequest({ attachmentId: ATTACHMENT_ID })).toEqual({
    attachmentId: ATTACHMENT_ID,
    categoryNames: [],
  });
});

it("refuses a malformed attachment id", () => {
  expectRefusal({ attachmentId: "not-a-uuid" }, { field: "attachmentId", code: "invalid" });
});

it("refuses more than 100 category names", () => {
  expectRefusal(
    { attachmentId: ATTACHMENT_ID, categoryNames: Array<string>(101).fill("Meals") },
    { field: "categoryNames", code: "too_many" },
  );
});

it("accepts 100 category names", () => {
  const categoryNames = Array<string>(100).fill("Meals");

  expect(parseReceiptReadRequest({ attachmentId: ATTACHMENT_ID, categoryNames })).toEqual({
    attachmentId: ATTACHMENT_ID,
    categoryNames,
  });
});

it.for([
  { name: "an empty name", categoryNames: [""] },
  { name: "a non-string entry", categoryNames: [42] },
  { name: "a name over 100 characters", categoryNames: ["a".repeat(101)] },
])("refuses $name in category names", ({ categoryNames }) => {
  expectRefusal(
    {
      attachmentId: ATTACHMENT_ID,
      categoryNames: categoryNames as unknown as string[],
    },
    { field: "categoryNames", code: "invalid" },
  );
});

it("accepts a 100-character category name", () => {
  const name = "a".repeat(100);

  expect(
    parseReceiptReadRequest({ attachmentId: ATTACHMENT_ID, categoryNames: [name] }).categoryNames,
  ).toEqual([name]);
});

function expectRefusal(
  input: Parameters<typeof parseReceiptReadRequest>[0],
  ...fieldErrors: FieldError[]
) {
  expect(() => parseReceiptReadRequest(input)).toThrow(
    expect.objectContaining({ name: "ApplicationError", code: "INVALID_INPUT", fieldErrors }),
  );
}
