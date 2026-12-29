import type { DocumentVisibility } from "@/__generated__/graphql";

import type { DocumentSubject } from "./cache";

/** How the upload route refused a file: its code, and the field one input field refused. */
export interface DocumentUploadRefusal {
  code: string;
  field?: string;
}

/** The stored document's id, null when the answer could not be read, or why the route refused the file. */
type DocumentUpload =
  | { documentId: string | null; refused?: undefined }
  | { documentId?: undefined; refused: DocumentUploadRefusal };

/**
 * Posts a document for an employee, or a company document, to the upload route. The route checks
 * the same rules as the browser's quick refusal, and the bytes.
 */
export async function uploadDocument({
  employee,
  category,
  folderId,
  name,
  file,
  visibility,
}: {
  employee: DocumentSubject;
  category: string;
  /** Null for the category's top level. */
  folderId: string | null;
  name: string;
  file: File;
  /** Left out, the document starts with its category's. */
  visibility?: DocumentVisibility;
}): Promise<DocumentUpload> {
  const query = new URLSearchParams({ category, fileName: file.name, name });
  if (employee) query.set("employeeId", employee.id);
  if (folderId) query.set("folderId", folderId);
  if (visibility) query.set("visibility", visibility);
  const response = await fetch(`/api/documents?${query.toString()}`, {
    method: "POST",
    body: file,
    credentials: "same-origin",
  });
  if (response.ok) {
    // The file is stored, so an answer cut off must not read as a failure that is sent again.
    const stored = (await response.json().catch(() => null)) as { document: { id: string } } | null;
    return { documentId: stored?.document.id ?? null };
  }
  const body = (await response.json().catch(() => null)) as DocumentUploadRefusal | null;
  return { refused: body ?? { code: "" } };
}
