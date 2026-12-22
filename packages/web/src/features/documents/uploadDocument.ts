import type { DocumentSubject } from "./cache";

/** How the upload route refused a file: its code, and the field one input field refused. */
export interface DocumentUploadRefusal {
  code: string;
  field?: string;
}

/**
 * Posts a document for an employee, or a company document, to the upload route; null once stored,
 * else why it was refused. The route checks the same rules as the browser's quick refusal, and the
 * bytes.
 */
export async function uploadDocument({
  employee,
  category,
  folderId,
  name,
  file,
}: {
  employee: DocumentSubject;
  category: string;
  /** Null for the category's top level. */
  folderId: string | null;
  name: string;
  file: File;
}): Promise<DocumentUploadRefusal | null> {
  const query = new URLSearchParams({ category, fileName: file.name, name });
  if (employee) query.set("employeeId", employee.id);
  if (folderId) query.set("folderId", folderId);
  const response = await fetch(`/api/documents?${query.toString()}`, {
    method: "POST",
    body: file,
    credentials: "same-origin",
  });
  if (response.ok) return null;
  const body = (await response.json().catch(() => null)) as DocumentUploadRefusal | null;
  return body ?? { code: "" };
}
