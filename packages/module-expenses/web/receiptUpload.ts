/** Posts one file on the record attachment route. Returns its id, or null when the upload fails. */
export async function postReceiptAttachment(file: File, expenseId: string): Promise<string | null> {
  const query = new URLSearchParams({
    recordType: "expenses.Expense",
    recordId: expenseId,
    name: file.name,
  });
  let response: Response;
  try {
    response = await fetch(`/api/record-attachments?${query}`, { method: "POST", body: file });
  } catch {
    return null;
  }
  if (response.status !== 201) return null;
  return attachmentIdOf(await response.json().catch(() => null));
}

function attachmentIdOf(body: unknown): string | null {
  if (typeof body !== "object" || body === null || !("attachment" in body)) return null;
  const attachment = body.attachment;
  if (typeof attachment !== "object" || attachment === null || !("id" in attachment)) return null;
  return typeof attachment.id === "string" ? attachment.id : null;
}
