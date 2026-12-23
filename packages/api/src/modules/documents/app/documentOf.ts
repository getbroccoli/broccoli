import type { DocumentRow, StoredDocumentCategory } from "../db";
import { type Document, type DocumentCategory, isGeneralCategory } from "../domain";

/** The document as the app returns it, without the stored file id or a status nothing sets yet. */
export function documentOf(row: DocumentRow): Document {
  return {
    id: row.id,
    employeeId: row.employeeId,
    category: row.category,
    visibility: row.visibility,
    folderId: row.folderId,
    name: row.name,
    sizeBytes: row.sizeBytes,
    mimeType: row.mimeType,
    addedByEmployeeId: row.addedByEmployeeId,
    addedAt: row.addedAt,
    updatedAt: row.updatedAt,
  };
}

/** The category as the app returns it. */
export function documentCategoryOf(row: StoredDocumentCategory): DocumentCategory {
  return {
    key: row.key,
    name: row.name,
    sensitive: row.sensitive,
    visibility: row.visibility,
    general: isGeneralCategory(row.key),
  };
}
