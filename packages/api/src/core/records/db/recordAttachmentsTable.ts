import { sql } from "drizzle-orm";
import { index, integer, pgTable, text, timestamp, uuid } from "drizzle-orm/pg-core";
import type { AuthorKind } from "@getbroccoli/sdk/records";

import { files } from "../../files";

/**
 * One file attached to one record of a module, of a type that turns attachments on. The bytes
 * live in `files`; a record's attachments leave with its type's `deleteAttachments`, never with a
 * cascade, so a module deletes them in its own transaction. A nightly job deletes those whose record
 * is gone without that, as an expense that leaves with its person.
 */
export const recordAttachments = pgTable(
  "record_attachments",
  {
    id: uuid("id")
      .primaryKey()
      .default(sql`uuidv7()`),
    recordType: text("record_type").notNull(),
    /** The canonical id, as the record type registers it. No foreign key: attachments outlive the row until deleted. */
    recordId: text("record_id").notNull(),
    /** One file belongs to one attachment, so deleting the row and the bytes is enough. */
    fileId: uuid("file_id")
      .notNull()
      .unique()
      .references(() => files.id),
    name: text("name").notNull(),
    sizeBytes: integer("size_bytes").notNull(),
    mimeType: text("mime_type").notNull(),
    /** The SHA-256 of the file's bytes, lowercase hex, so modules can find exact duplicates. */
    sha256: text("sha256").notNull(),
    /** Who added it, as history stores an author: a person, their agent, or Broccoli itself. */
    addedByKind: text("added_by_kind").$type<Lowercase<AuthorKind>>().notNull(),
    addedById: text("added_by_id"),
    addedAt: timestamp("added_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    // Serves a record's oldest-first attachments, which is also the keyset of its cursor.
    index("record_attachments_record_idx").on(table.recordType, table.recordId, table.id),
    index("record_attachments_sha256_idx").on(table.sha256),
  ],
);
