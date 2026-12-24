import { expect, it } from "vitest";

import { isReceiptFile } from "./receiptUpload";

it.each([
  ["cafe.pdf", "application/pdf", true],
  ["cafe.jpg", "image/jpeg", true],
  ["IMG_1.HEIC", "", true],
  ["notes.txt", "text/plain", false],
  ["notes", "", false],
])("%s (%s) can be a receipt: %s", (name, type, expected) => {
  expect(isReceiptFile({ name, type })).toBe(expected);
});
