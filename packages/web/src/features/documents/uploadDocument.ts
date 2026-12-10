/** How the upload route refused a file: its code, and the field one input field refused. */
export interface DocumentUploadRefusal {
  code: string;
  field?: string;
}

/**
 * Posts a document for an employee to the upload route; null once stored, else why it was refused.
 * The route checks the same rules as the browser's quick refusal, and the bytes.
 */
export async function uploadDocument({
  employeeId,
  category,
  name,
  file,
}: {
  employeeId: string;
  category: string;
  name: string;
  file: File;
}): Promise<DocumentUploadRefusal | null> {
  const query = new URLSearchParams({ employeeId, category, fileName: file.name, name });
  const response = await fetch(`/api/documents?${query.toString()}`, {
    method: "POST",
    body: file,
    credentials: "same-origin",
  });
  if (response.ok) return null;
  const body = (await response.json().catch(() => null)) as DocumentUploadRefusal | null;
  return body ?? { code: "" };
}
