import { expect, it } from "vitest";

import { attachmentRefusalOf, attachmentUploadErrorText } from "./attachmentRefusal";

it.for(["pdf", "png", "jpg", "jpeg", "heic", "docx", "xlsx", "txt", "md", "csv", "json", "PdF"])(
  "accepts a .%s file at the upload limit",
  (extension) => {
    expect(attachmentRefusalOf({ name: `report.${extension}`, size: 10 * 1024 * 1024 })).toBeNull();
  },
);

it("refuses a file one byte over the upload limit", () => {
  expect(attachmentRefusalOf({ name: "report.pdf", size: 10 * 1024 * 1024 + 1 })).toBe("too_large");
});

it("refuses an empty file", () => {
  expect(attachmentRefusalOf({ name: "report.pdf", size: 0 })).toBe("empty_file");
});

it.for(["report.svg", "report", "report.pdf."])("refuses the extension of %s", (name) => {
  expect(attachmentRefusalOf({ name, size: 1 })).toBe("unsupported_file");
});

it.for([
  ["too_large", "This file is larger than 10 MB."],
  ["unsupported_file", "This file type is not accepted."],
  ["file_content_mismatch", "The file content does not match its type."],
  ["empty_file", "This file is empty."],
  ["invalid_name", "Choose a file with a name."],
  ["forbidden", "You cannot change attachments on this record."],
  ["not_found", "Record not found."],
  ["encoded_body", "Upload the file without compression."],
  ["rate_limited", "Too many uploads. Try again later."],
  ["unknown", "The file could not be uploaded."],
] as const)("explains the %s upload refusal", ([code, sentence]) => {
  expect(attachmentUploadErrorText(code)).toBe(sentence);
});
