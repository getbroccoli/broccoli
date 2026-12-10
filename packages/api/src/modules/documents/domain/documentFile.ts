import { invalidInput } from "@getbroccoli/sdk";

import {
  checkUploadedFileContent,
  parseUploadedFileName,
  sanitiseFileName,
  type UploadedFile,
} from "../../../core/files";

/** The longest name a document may have, the same cap as the name of the file it came from. */
const MAX_DOCUMENT_NAME_LENGTH = 255;

/** The types a document may be, each with the extensions a download name may already carry. */
const DOCUMENT_TYPES: readonly {
  mimeType: string;
  extensions: readonly string[];
}[] = [
  { mimeType: "application/pdf", extensions: [".pdf"] },
  { mimeType: "image/png", extensions: [".png"] },
  { mimeType: "image/jpeg", extensions: [".jpg", ".jpeg"] },
  { mimeType: "image/heic", extensions: [".heic"] },
  {
    mimeType: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
    extensions: [".docx"],
  },
  {
    mimeType: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
    extensions: [".xlsx"],
  },
  { mimeType: "text/plain", extensions: [".txt"] },
];

const DOCUMENT_TYPE_BY_MIME_TYPE = new Map(
  DOCUMENT_TYPES.map((type) => [type.mimeType, type] as const),
);

/** The only types a browser opens inline: HEIC renders in Safari alone, and the rest download. */
const INLINE_MIME_TYPES = new Set(["application/pdf", "image/png", "image/jpeg"]);

/**
 * The uploaded document's sanitised name and MIME type, or an INVALID_INPUT refusal on its `file`
 * field: a type documents do not take, or bytes that do not match their extension's type.
 */
export function checkDocumentType(fileName: unknown, bytes: Buffer): UploadedFile {
  const uploaded = parseUploadedFileName(fileName);
  if (!DOCUMENT_TYPE_BY_MIME_TYPE.has(uploaded.mimeType)) {
    throw invalidInput([{ field: "file", code: "unsupported_file" }]);
  }
  checkUploadedFileContent(uploaded.mimeType, bytes);
  return uploaded;
}

/** True for the types the preview shows inline; every other document downloads. */
export function opensInline(mimeType: string): boolean {
  return INLINE_MIME_TYPES.has(mimeType);
}

/** A typed document name under the same rules as a file's, or INVALID_INPUT on its `name` field. */
export function documentNameOf(raw: string): string {
  const name = sanitiseFileName(raw);
  if (name === "") {
    throw invalidInput([{ field: "name", code: "name_required" }]);
  }
  if (name.length > MAX_DOCUMENT_NAME_LENGTH) {
    throw invalidInput([{ field: "name", code: "name_too_long" }]);
  }
  return name;
}

/** The name to save a download under, with its type's extension when the name lacks it. */
export function downloadNameOf(name: string, mimeType: string): string {
  const extensions = DOCUMENT_TYPE_BY_MIME_TYPE.get(mimeType)?.extensions ?? [];
  const lowercased = name.toLowerCase();
  if (extensions.some((extension) => lowercased.endsWith(extension))) {
    return name;
  }
  return name + (extensions[0] ?? "");
}
