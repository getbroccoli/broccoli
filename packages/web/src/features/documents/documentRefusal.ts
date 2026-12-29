import { PayloadFailure } from "@getbroccoli/web-sdk/data";
import { MAX_ATTACHMENT_BYTES } from "@getbroccoli/web-sdk/records";

import { type MessageKey, t } from "@/i18n";

/** The extensions an upload accepts, as the server lists them; the server stays the authority. */
const DOCUMENT_EXTENSIONS = new Set(["pdf", "png", "jpg", "jpeg", "heic", "docx", "xlsx", "txt"]);

/** Why a chosen file cannot be uploaded, as the route's code; null when it can. */
export type DocumentRefusal = "too_large" | "empty_file" | "unsupported_file";

/** The English sentence for each refusal code the route or a payload answers. */
const ERROR_KEYS: Record<string, MessageKey> = {
  too_large: "documents.error.tooLarge",
  unsupported_file: "documents.error.unsupportedFile",
  file_content_mismatch: "documents.error.fileContentMismatch",
  empty_file: "documents.error.emptyFile",
  invalid_name: "documents.error.invalidName",
  encoded_body: "documents.error.encodedBody",
  rate_limited: "documents.error.rateLimited",
  unknown_category: "documents.error.unknownCategory",
  name_required: "documents.error.nameRequired",
  name_too_long: "documents.error.nameTooLong",
  forbidden: "documents.error.forbidden",
  not_found: "documents.error.notFound",
  required: "documents.error.nameRequired",
  too_long: "documents.error.folderNameTooLong",
  invalid: "documents.error.folderNameInvalid",
  taken: "documents.error.folderNameTaken",
  invalid_folder: "documents.error.invalidFolder",
};

/**
 * Why the file cannot be uploaded, checked before sending for a quick answer; the server still
 * checks the same rules and the bytes.
 */
export function documentRefusalOf(file: Pick<File, "name" | "size">): DocumentRefusal | null {
  if (file.size === 0) return "empty_file";
  if (file.size > MAX_ATTACHMENT_BYTES) return "too_large";
  const extension = file.name.slice(file.name.lastIndexOf(".") + 1).toLowerCase();
  return DOCUMENT_EXTENSIONS.has(extension) ? null : "unsupported_file";
}

/** The English sentence for a refusal's code, and the generic one for a code it does not know. */
export function documentUploadErrorText(code: string): string {
  return t(ERROR_KEYS[code] ?? "documents.error.uploadFailed");
}

/** What a failed change says: the server's sentence, or the generic one when no answer came back; null when it did not fail. */
export function changeFailureText({
  error,
  payloadError,
}: {
  error?: unknown;
  payloadError: { message: string } | null;
}): string | null {
  return payloadError?.message ?? (error ? t("documents.error.changeFailed") : null);
}

/** What a refused document change says, from what its mutation rejected with; null when it did not fail. */
export function refusalText(error: unknown): string | null {
  const payloadError =
    error instanceof PayloadFailure ? (error.payloadError as { message: string }) : null;
  return changeFailureText({ error, payloadError });
}

/** Whether a document change failed because the viewer has no such document any more. */
export function isAlreadyGone(error: unknown): boolean {
  return (
    error instanceof PayloadFailure &&
    (error.payloadError as { __typename?: string }).__typename === "NotFoundError"
  );
}
