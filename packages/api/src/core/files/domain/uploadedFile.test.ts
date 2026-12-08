import { expect, it } from "vitest";

import { checkUploadedFileContent, parseUploadedFileName } from "./uploadedFile";

const png = Buffer.from("89504e470d0a1a0a", "hex");
const jpeg = Buffer.from("ffd8ff", "hex");
const zip = Buffer.from("504b0304", "hex");

it.each([
  ["plan.PDF", "application/pdf", Buffer.from("%PDF-1.7")],
  ["photo.png", "image/png", png],
  ["photo.jpg", "image/jpeg", jpeg],
  ["photo.jpeg", "image/jpeg", jpeg],
  ["photo.heic", "image/heic", Buffer.from("0000ftypheic")],
  ["plan.docx", "application/vnd.openxmlformats-officedocument.wordprocessingml.document", zip],
  ["budget.xlsx", "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet", zip],
  ["notes.txt", "text/plain", Buffer.from("café")],
  ["notes.md", "text/markdown", Buffer.from("# Notes")],
  ["items.csv", "text/csv", Buffer.from("id,name")],
  ["draft.json", "application/json", Buffer.from('{"unfinished":')],
] as const)("accepts %s with its matching content", (name, mimeType, bytes) => {
  const file = parseUploadedFileName(name);
  expect(file.mimeType).toBe(mimeType);
  expect(() => checkUploadedFileContent(file.mimeType, bytes)).not.toThrow();
});

it.each([
  ["plan.pdf", png],
  ["photo.png", Buffer.from("<html>")],
  ["notes.txt", Buffer.from([65, 0, 66])],
  ["notes.txt", Buffer.from([0xc3, 0x28])],
  ["photo.heic", Buffer.from("0000ftypmp42")],
] as const)("refuses content that does not match %s", (name, bytes) => {
  const file = parseUploadedFileName(name);
  expect(() => checkUploadedFileContent(file.mimeType, bytes)).toThrowError(
    invalidFile("file_content_mismatch"),
  );
});

it.each(["image.svg", "page.html", "program.exe", "notes", "plan.PDF."])(
  "refuses the extension of %s before receiving content",
  (name) => {
    expect(() => parseUploadedFileName(name)).toThrowError(invalidFile("unsupported_file"));
  },
);

it("removes path separators and control characters and normalises the displayed name", () => {
  expect(parseUploadedFileName("  ../cafe\u0301\\x\u0001.pdf  ").name).toBe("..caféx.pdf");
});

it("limits the displayed name to 255 characters while preserving the extension", () => {
  expect(parseUploadedFileName("a".repeat(300) + ".pdf").name).toBe("a".repeat(251) + ".pdf");
});

it("refuses a name whose stem is empty after sanitising", () => {
  expect(() => parseUploadedFileName("  /.pdf  ")).toThrowError(invalidFile("invalid_name"));
});

it("refuses an empty file", () => {
  const file = parseUploadedFileName("notes.txt");
  expect(() => checkUploadedFileContent(file.mimeType, Buffer.alloc(0))).toThrowError(
    invalidFile("empty_file"),
  );
});

function invalidFile(code: string) {
  // eslint-disable-next-line @typescript-eslint/no-unsafe-return -- vitest types its asymmetric matcher as any.
  return expect.objectContaining({
    code: "INVALID_INPUT",
    fieldErrors: [{ field: "file", code }],
  });
}
