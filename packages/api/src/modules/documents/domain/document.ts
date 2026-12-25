import type { Subject } from "@getbroccoli/sdk/security";

import type { DocumentVisibility, EmployeeDocumentVisibility } from "./documentVisibility";

/** A place a document belongs, such as Contract or Handbook. */
export interface DocumentCategory {
  key: string;
  name: string;
  /** Reached only by grants naming it, and by the owner. */
  sensitive: boolean;
  /**
   * Who sees its files: every file of a company category, and what a new file of an employee
   * category starts with. Null leaves both to the permission profiles.
   */
  visibility: DocumentVisibility | null;
  /** The only category of its kind, in a company that keeps those files without categories. */
  general: boolean;
}

/** A document as the product knows it: the row's facts, never its bytes. */
export interface Document {
  id: string;
  /** Null for a company document. */
  employeeId: string | null;
  category: string;
  /** Who sees this file; null for a company document, or a file read by permission profile. */
  visibility: EmployeeDocumentVisibility | null;
  /** Null at the category's top level. */
  folderId: string | null;
  name: string;
  sizeBytes: number;
  mimeType: string;
  addedByEmployeeId: string | null;
  addedAt: Date;
  updatedAt: Date;
}

/**
 * A company document's subject: it is about nobody, so it is public, and every read scope holds
 * that subject.
 */
export const COMPANY_DOCUMENT_SUBJECT: Subject = "public";
