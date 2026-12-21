import type { DocumentRow } from "../db";
import type { Document } from "../domain";

/** The document as the app returns it, without the stored file id or a status nothing sets yet. */
export function documentOf(row: DocumentRow): Document {
  return {
    id: row.id,
    employeeId: row.employeeId,
    category: row.category,
    folderId: row.folderId,
    name: row.name,
    sizeBytes: row.sizeBytes,
    mimeType: row.mimeType,
    addedByEmployeeId: row.addedByEmployeeId,
    addedAt: row.addedAt,
    updatedAt: row.updatedAt,
  };
}
