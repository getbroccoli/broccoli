/** The files a receipt can be, as a file input takes them. */
export const RECEIPT_TYPES = "application/pdf,image/jpeg,image/png,image/heic";

/** The largest file an upload accepts, as the server takes it. */
const MAX_RECEIPT_BYTES = 10 * 1024 * 1024;

/** Why a file cannot be a receipt, as its message; null when it can. The server names files by extension too. */
export function receiptRefusal({ name, size }: Pick<File, "name" | "size">) {
  if (!/\.(pdf|jpe?g|png|heic)$/i.test(name.trim())) return "expenses.notReceiptFile";
  if (size === 0) return "expenses.receiptEmpty";
  return size > MAX_RECEIPT_BYTES ? "expenses.receiptTooLarge" : null;
}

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
