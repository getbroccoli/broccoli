import type { DocumentRow, StoredDocumentCategory } from "../db";
import { type Document, type DocumentCategory, keepsCategories } from "../domain";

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

/** The categories as the app returns them, from every one the company has. */
export function documentCategoriesOf(rows: readonly StoredDocumentCategory[]): DocumentCategory[] {
  return rows.map(({ key, name, kind, sensitive, visibility }) => ({
    key,
    name,
    sensitive,
    visibility,
    general: !keepsCategories(rows.filter((row) => row.kind === kind)),
  }));
}
