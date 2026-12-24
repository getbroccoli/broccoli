import { expect, it } from "vitest";

import { receiptRefusal } from "./receiptUpload";

const TEN_MB = 10 * 1024 * 1024;

it.each([
  ["cafe.pdf", TEN_MB, null],
  ["IMG_1.HEIC", 1, null],
  ["cafe.pdf ", 1, null],
  ["IMG_1.heif", 1, "expenses.notReceiptFile"],
  ["notes.txt", 1, "expenses.notReceiptFile"],
  ["notes", 1, "expenses.notReceiptFile"],
  ["cafe.jpg", 0, "expenses.receiptEmpty"],
  ["cafe.jpg", TEN_MB + 1, "expenses.receiptTooLarge"],
])("%s of %i bytes is refused with %s", (name, size, refusal) => {
  expect(receiptRefusal({ name, size })).toBe(refusal);
});
