import { expect, it } from "vitest";

import { checkDocumentType, documentNameOf, downloadNameOf, opensInline } from "./documentFile";

const PDF = Buffer.from("%PDF-1.7");
const PNG = Buffer.from("89504e470d0a1a0a", "hex");
const JPEG = Buffer.from("ffd8ff", "hex");
const ZIP = Buffer.from("504b0304", "hex");
const DOCX = "application/vnd.openxmlformats-officedocument.wordprocessingml.document";
const XLSX = "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet";

it.each([
  ["contract.pdf", "application/pdf", PDF],
  ["passport.png", "image/png", PNG],
  ["passport.jpg", "image/jpeg", JPEG],
  ["passport.jpeg", "image/jpeg", JPEG],
  ["passport.heic", "image/heic", Buffer.from("0000ftypheic")],
  ["offer.docx", DOCX, ZIP],
  ["hours.xlsx", XLSX, ZIP],
  ["notes.txt", "text/plain", Buffer.from("café")],
] as const)("accepts PDF, PNG, JPEG, HEIC, DOCX, XLSX and TXT: %s", (fileName, mimeType, bytes) => {
  expect(checkDocumentType(fileName, bytes)).toEqual({ name: fileName, mimeType });
});

it.each([
  ["tool.exe", Buffer.from("MZ")],
  ["logo.svg", Buffer.from("<svg/>")],
  ["page.html", Buffer.from("<html>")],
  ["notes.md", Buffer.from("# Notes")],
  ["items.csv", Buffer.from("id,name")],
  ["data.json", Buffer.from("{}")],
] as const)(
  "refuses .exe, .svg, .html, .md, .csv and .json as unsupported_file: %s",
  (fileName, bytes) => {
    expect(() => checkDocumentType(fileName, bytes)).toThrowError(
      refusal("file", "unsupported_file"),
    );
  },
);

it.each([
  ["scan.pdf", PNG],
  ["scan.pdf", Buffer.from("MZ\x90\x00")],
] as const)(
  "refuses a PNG named .pdf and an exe named .pdf as file_content_mismatch",
  (fileName, bytes) => {
    expect(() => checkDocumentType(fileName, bytes)).toThrowError(
      refusal("file", "file_content_mismatch"),
    );
  },
);

it("opens only PDF, PNG and JPEG inline", () => {
  expect(
    ["application/pdf", "image/png", "image/jpeg", "image/heic", DOCX, XLSX, "text/plain"].map(
      opensInline,
    ),
  ).toEqual([true, true, true, false, false, false, false]);
});

it("strips control characters, slashes and backslashes from a name", () => {
  expect(documentNameOf("  ../Ana\u0001\\contract\r\n.pdf  ")).toBe("..Anacontract.pdf");
});

it("refuses an empty name and a name over 255 characters", () => {
  expect(() => documentNameOf(" /\u0001\\ ")).toThrowError(refusal("name", "name_required"));
  expect(() => documentNameOf("a".repeat(256))).toThrowError(refusal("name", "name_too_long"));
  expect(documentNameOf("a".repeat(255))).toBe("a".repeat(255));
});

it("adds the type's extension to a download name that lacks it", () => {
  expect(downloadNameOf("Contract", "application/pdf")).toBe("Contract.pdf");
  expect(downloadNameOf("Contract.PDF", "application/pdf")).toBe("Contract.PDF");
  expect(downloadNameOf("Passport", "image/jpeg")).toBe("Passport.jpg");
  expect(downloadNameOf("Passport.jpeg", "image/jpeg")).toBe("Passport.jpeg");
  expect(downloadNameOf("Offer.pdf", DOCX)).toBe("Offer.pdf.docx");
});

function refusal(field: string, code: string) {
  // eslint-disable-next-line @typescript-eslint/no-unsafe-return -- vitest types its asymmetric matcher as any.
  return expect.objectContaining({ code: "INVALID_INPUT", fieldErrors: [{ field, code }] });
}
