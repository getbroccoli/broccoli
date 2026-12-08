/** Where a record attachment is downloaded from; the router mounts it under `/api`. */
export const RECORD_ATTACHMENTS_PATH = "/api/record-attachments";

/** Where an agent uploads with a one-time link; the router mounts it under `/api`. */
export const RECORD_ATTACHMENT_LINK_PATH = `${RECORD_ATTACHMENTS_PATH}/by-link`;

/** The relative, same-origin URL a list, an upload answer and history's reference use for an attachment. */
export function recordAttachmentUrl(id: string): string {
  return `${RECORD_ATTACHMENTS_PATH}/${id}`;
}
