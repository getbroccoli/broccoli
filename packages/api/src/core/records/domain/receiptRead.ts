import { invalidInput, parseUuid } from "@getbroccoli/sdk";
import type { FieldError } from "@getbroccoli/sdk";
import type { ReceiptReadInput } from "@getbroccoli/sdk/files";

/** Most category names one receipt read may offer the model. */
const MAX_CATEGORY_NAMES = 100;

/** Longest category name one receipt read may offer the model. */
const MAX_CATEGORY_NAME_LENGTH = 100;

/** A receipt read request with a canonical attachment id and the category names to offer. */
export interface ParsedReceiptReadInput {
  attachmentId: string;
  categoryNames: string[];
}

/** Checks a receipt read request once at the boundary, refusing a bad id or category list. */
export function parseReceiptReadRequest(input: ReceiptReadInput): ParsedReceiptReadInput {
  const attachmentId = parseUuid(input.attachmentId);
  if (!attachmentId) {
    throw invalidInput([{ field: "attachmentId", code: "invalid" }]);
  }
  const categoryNames = [...(input.categoryNames ?? [])];
  const problem = categoryNamesProblemOf(categoryNames);
  if (problem) {
    throw invalidInput([problem]);
  }
  return { attachmentId, categoryNames };
}

function categoryNamesProblemOf(categoryNames: readonly unknown[]): FieldError | undefined {
  if (categoryNames.length > MAX_CATEGORY_NAMES) {
    return { field: "categoryNames", code: "too_many" };
  }
  for (const name of categoryNames) {
    if (typeof name !== "string" || name.length === 0 || name.length > MAX_CATEGORY_NAME_LENGTH) {
      return { field: "categoryNames", code: "invalid" };
    }
  }
  return undefined;
}
