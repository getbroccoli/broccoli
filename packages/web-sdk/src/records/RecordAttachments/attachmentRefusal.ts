import { type MessageKey, t } from "../../copy";

/** The largest file an upload accepts, as the server takes it. */
export const MAX_ATTACHMENT_BYTES = 10 * 1024 * 1024;

/** The extensions an upload accepts, as the server lists them; the server stays the authority. */
const ATTACHMENT_EXTENSIONS = new Set([
  "pdf",
  "png",
  "jpg",
  "jpeg",
  "heic",
  "docx",
  "xlsx",
  "txt",
  "md",
  "csv",
  "json",
]);

/** Why a chosen file cannot be uploaded, as the route's code; null when it can. */
export type AttachmentRefusal = "too_large" | "empty_file" | "unsupported_file";

/** The English sentence for each upload refusal code the route answers. */
const UPLOAD_ERROR_KEYS: Record<string, MessageKey> = {
  too_large: "attachments.tooLarge",
  unsupported_file: "attachments.unsupportedFile",
  file_content_mismatch: "attachments.fileContentMismatch",
  empty_file: "attachments.emptyFile",
  invalid_name: "attachments.invalidName",
  forbidden: "attachments.forbidden",
  not_found: "attachments.notFound",
  record_changed: "attachments.recordChanged",
  encoded_body: "attachments.encodedBody",
  rate_limited: "attachments.rateLimited",
};

/**
 * Why the file cannot be uploaded, checked before sending for a quick answer; the server still
 * checks the same rules and the bytes.
 */
export function attachmentRefusalOf(file: Pick<File, "name" | "size">): AttachmentRefusal | null {
  if (file.size === 0) return "empty_file";
  if (file.size > MAX_ATTACHMENT_BYTES) return "too_large";
  const extension = file.name.slice(file.name.lastIndexOf(".") + 1).toLowerCase();
  return ATTACHMENT_EXTENSIONS.has(extension) ? null : "unsupported_file";
}

/** The English sentence for a failed upload's code, and the generic one for a code it does not know. */
export function attachmentUploadErrorText(code: string): string {
  return t(UPLOAD_ERROR_KEYS[code] ?? "attachments.uploadFailed");
}
