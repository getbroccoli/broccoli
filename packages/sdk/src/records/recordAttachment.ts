import type { HistoryAuthor, RecordType } from "./recordHistory";

/** One file attached to one record: its name and type, who added it, and where it downloads from. */
export interface RecordAttachment {
  id: string;
  recordType: RecordType;
  /** The record's canonical id, as its type registers it. */
  recordId: string;
  /** The sanitised display name, which history keeps after the file is deleted. */
  name: string;
  sizeBytes: number;
  mimeType: string;
  /** The SHA-256 of the file's bytes, lowercase hex, so a module can find exact duplicates. */
  sha256: string;
  addedBy: HistoryAuthor;
  addedAt: Date;
  /** The relative, same-origin path that downloads it. */
  url: string;
}

/** A file a trusted caller, such as a demo part, attaches to one of its records. */
export interface RecordAttachmentInput {
  recordType: RecordType;
  recordId: string;
  name: string;
  bytes: Buffer;
}

/** Where an agent uploads one file to one record; the origin makes the link absolute for its shell. */
export interface RecordAttachmentUploadLinkInput {
  recordType: RecordType;
  recordId: string;
  fileName: string;
  origin: string;
}

/** A one-time link for an agent's shell: the URL, when it stops working, and the command that uploads. */
export interface RecordAttachmentUploadLink {
  uploadUrl: string;
  expiresAt: string;
  command: string;
}
