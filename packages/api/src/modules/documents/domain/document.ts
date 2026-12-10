import type { Subject } from "@getbroccoli/sdk/security";

/** A place a document belongs, such as Contract or Handbook. */
export interface DocumentCategory {
  key: string;
  name: string;
}

/** A document as the product knows it: the row's facts, never its bytes. */
export interface Document {
  id: string;
  /** Null for a company document. */
  employeeId: string | null;
  category: string;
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
