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
