import { expect, it } from "vitest";

import { receiptRefusal, refusedReceiptsText } from "./receiptUpload";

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

it("names every refused file under its reason, and no file that can be a receipt", () => {
  const files = [
    { name: "cafe.pdf", size: 1 },
    { name: "notes.txt", size: 1 },
    { name: "taxi.pdf", size: 0 },
    { name: "plan.docx", size: 1 },
  ];

  expect(refusedReceiptsText(files)).toBe(
    "notes.txt, plan.docx: not a PDF, JPG, PNG or HEIC file. taxi.pdf: empty file.",
  );
  expect(refusedReceiptsText(files.slice(0, 1))).toBe("");
});
