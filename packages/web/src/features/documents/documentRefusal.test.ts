import { PayloadFailure } from "@getbroccoli/web-sdk/data";
import { expect, it } from "vitest";

import {
  changeFailureText,
  documentRefusalOf,
  documentUploadErrorText,
  isAlreadyGone,
} from "./documentRefusal";

const LIMIT = 10 * 1024 * 1024;

it("refuses an empty file, a file over 10 MB and the extensions documents do not take", () => {
  const accepted = ["pdf", "png", "jpg", "jpeg", "heic", "docx", "xlsx", "txt", "PdF"].map(
    (extension) => documentRefusalOf({ name: `report.${extension}`, size: LIMIT }),
  );
  const refused = ["report.md", "report.csv", "report.json", "tool.exe", "report"].map((name) =>
    documentRefusalOf({ name, size: 1 }),
  );

  expect(accepted).toEqual(Array(9).fill(null));
  expect(refused).toEqual(Array(5).fill("unsupported_file"));
  expect(documentRefusalOf({ name: "report.pdf", size: 0 })).toBe("empty_file");
  expect(documentRefusalOf({ name: "report.pdf", size: LIMIT + 1 })).toBe("too_large");
});

it("maps each route code to its sentence and an unknown code to the generic one", () => {
  const sentences = {
    too_large: "This file is larger than 10 MB.",
    unsupported_file: "Add a PDF, PNG, JPEG, HEIC, DOCX, XLSX or TXT file.",
    file_content_mismatch: "The file content does not match its type.",
    empty_file: "This file is empty.",
    invalid_name: "Choose a file with a name.",
    encoded_body: "Upload the file without compression.",
    rate_limited: "Too many uploads. Try again later.",
    unknown_category: "Choose a category.",
    name_required: "Enter a name.",
    name_too_long: "Use 255 characters or fewer.",
    forbidden: "You can’t change this employee’s documents.",
    not_found: "This document no longer exists.",
    unknown: "The document could not be added.",
  };

  const texts = Object.fromEntries(
    Object.keys(sentences).map((code) => [code, documentUploadErrorText(code)]),
  );

  expect(texts).toEqual(sentences);
});

it("says why a change failed, also when no answer came back, and nothing when it did not fail", () => {
  const refused = { message: "A folder with this name is already here." };

  expect(changeFailureText({ payloadError: refused })).toBe(refused.message);
  expect(changeFailureText({ payloadError: null, error: new Error("Failed to fetch") })).toBe(
    "The change couldn’t be saved. Try again.",
  );
  expect(changeFailureText({ payloadError: null })).toBeNull();
});

it("knows a refusal of a document that is gone from any other failure", () => {
  const refusal = (__typename: string) => new PayloadFailure({ __typename, message: "No." });

  expect(isAlreadyGone(refusal("NotFoundError"))).toBe(true);
  expect(isAlreadyGone(refusal("ForbiddenError"))).toBe(false);
  expect(isAlreadyGone(new Error("Failed to fetch"))).toBe(false);
});
