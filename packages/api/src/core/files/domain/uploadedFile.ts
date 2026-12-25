import { type ApplicationError, invalidInput } from "@getbroccoli/sdk";

/** Ten mebibytes: the product's limit for one uploaded file, checked before the body is read. */
export const MAX_UPLOADED_FILE_BYTES = 10 * 1024 * 1024;

/** Answers for an empty file, which only a preview's copy of live holds: its bytes stay behind. */
export const NOT_COPIED_MESSAGE = "Not copied to the preview.";

/** A file as the browser named it: the displayed name, sanitised, and the type Broccoli serves it as. */
export interface UploadedFile {
  name: string;
  mimeType: string;
}

/**
 * The sanitised name of an uploaded file and the MIME type its extension gives it, or a refusal of
 * the `file` field: `unsupported_file` for a missing or unlisted extension, `invalid_name` for a
 * name with nothing before its extension.
 */
export function parseUploadedFileName(raw: unknown): UploadedFile {
  if (typeof raw !== "string") {
    throw refuseFile("unsupported_file");
  }
  const name = sanitiseFileName(raw);
  const extension = extensionOf(name);
  const type = TYPES_BY_EXTENSION.get(extension);
  if (!type) {
    throw refuseFile("unsupported_file");
  }
  const kept = keepExtension(name, extension);
  if (stemOf(kept, extension) === "") {
    throw refuseFile("invalid_name");
  }
  return { name: kept, mimeType: type.mimeType };
}

/**
 * Refuses bytes that are empty or do not match their extension's type, with the `file` field code
 * `empty_file` or `file_content_mismatch`. The type comes from the extension, never the request.
 */
export function checkUploadedFileContent(mimeType: string, bytes: Buffer): void {
  if (bytes.length === 0) {
    throw refuseFile("empty_file");
  }
  const type = TYPES_BY_MIME_TYPE.get(mimeType);
  if (type?.matchesContent(bytes)) {
    return;
  }
  throw refuseFile(type ? "file_content_mismatch" : "unsupported_file");
}

/** Why an uploaded file was refused; the API's field code for `file`. */
type UploadedFileRefusal =
  "unsupported_file" | "invalid_name" | "file_content_mismatch" | "empty_file";

interface UploadedFileType {
  extensions: readonly string[];
  mimeType: string;
  matchesContent: (bytes: Buffer) => boolean;
}

/** The types a record can attach, each with the bytes that tell it apart from a renamed file. */
const UPLOADED_FILE_TYPES: readonly UploadedFileType[] = [
  { extensions: [".pdf"], mimeType: "application/pdf", matchesContent: hasPdfSignature },
  { extensions: [".png"], mimeType: "image/png", matchesContent: hasPngSignature },
  { extensions: [".jpg", ".jpeg"], mimeType: "image/jpeg", matchesContent: hasJpegSignature },
  { extensions: [".heic"], mimeType: "image/heic", matchesContent: hasHeicSignature },
  {
    extensions: [".docx"],
    mimeType: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
    matchesContent: hasZipSignature,
  },
  {
    extensions: [".xlsx"],
    mimeType: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
    matchesContent: hasZipSignature,
  },
  { extensions: [".txt"], mimeType: "text/plain", matchesContent: isUtf8Text },
  { extensions: [".md"], mimeType: "text/markdown", matchesContent: isUtf8Text },
  { extensions: [".csv"], mimeType: "text/csv", matchesContent: isUtf8Text },
  { extensions: [".json"], mimeType: "application/json", matchesContent: isUtf8Text },
];

const TYPES_BY_EXTENSION = new Map(
  UPLOADED_FILE_TYPES.flatMap((type) =>
    type.extensions.map((extension) => [extension, type] as const),
  ),
);

const TYPES_BY_MIME_TYPE = new Map(
  UPLOADED_FILE_TYPES.map((type) => [type.mimeType, type] as const),
);

/** A display label of at most 255 characters, the same cap as a staff file's name. */
const MAX_UPLOADED_FILE_NAME_LENGTH = 255;

const CONTROL_OR_PATH_SEPARATOR = /[\p{Cc}\\/]/gu;

/** Keeps the extension: a long stem is cut, not the type the name promises. */
function keepExtension(name: string, extension: string): string {
  if (name.length <= MAX_UPLOADED_FILE_NAME_LENGTH) {
    return name;
  }
  return name.slice(0, MAX_UPLOADED_FILE_NAME_LENGTH - extension.length) + extension;
}

/** The lowercased extension, `.pdf`, or `""` for a name with no dot or a trailing dot. */
function extensionOf(name: string): string {
  const dot = name.lastIndexOf(".");
  return dot === -1 ? "" : name.slice(dot).toLowerCase();
}

function stemOf(name: string, extension: string): string {
  return name.slice(0, name.length - extension.length);
}

/** NFC, with control characters and both path separators removed, and its edges trimmed. */
export function sanitiseFileName(raw: string): string {
  return raw.normalize("NFC").replace(CONTROL_OR_PATH_SEPARATOR, "").trim();
}

function refuseFile(code: UploadedFileRefusal): ApplicationError {
  return invalidInput([{ field: "file", code }]);
}

const PDF_SIGNATURE = Buffer.from("%PDF-");
const PNG_SIGNATURE = Buffer.from("89504e470d0a1a0a", "hex");
const JPEG_SIGNATURE = Buffer.from("ffd8ff", "hex");
const ZIP_SIGNATURE = Buffer.from("504b0304", "hex");
const HEIF_BRANDS = new Set([
  "heic",
  "heix",
  "hevc",
  "heim",
  "heis",
  "hevm",
  "hevs",
  "mif1",
  "msf1",
]);
const UTF8 = new TextDecoder("utf-8", { fatal: true });

function hasPdfSignature(bytes: Buffer): boolean {
  return hasSignature(bytes, PDF_SIGNATURE);
}

function hasPngSignature(bytes: Buffer): boolean {
  return hasSignature(bytes, PNG_SIGNATURE);
}

function hasJpegSignature(bytes: Buffer): boolean {
  return hasSignature(bytes, JPEG_SIGNATURE);
}

function hasZipSignature(bytes: Buffer): boolean {
  return hasSignature(bytes, ZIP_SIGNATURE);
}

/** A HEIF image names its brand at offset 8, after the `ftyp` box type at offset 4. */
function hasHeicSignature(bytes: Buffer): boolean {
  return (
    bytes.subarray(4, 8).toString("latin1") === "ftyp" &&
    HEIF_BRANDS.has(bytes.subarray(8, 12).toString("latin1"))
  );
}

/** Text is valid UTF-8 and holds no NUL, which a binary renamed `.txt` would. */
function isUtf8Text(bytes: Buffer): boolean {
  if (bytes.includes(0)) {
    return false;
  }
  try {
    UTF8.decode(bytes);
    return true;
  } catch {
    return false;
  }
}

function hasSignature(bytes: Buffer, signature: Buffer): boolean {
  return bytes.length >= signature.length && bytes.subarray(0, signature.length).equals(signature);
}
