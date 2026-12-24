import { toast } from "sonner";

import { t } from "./i18n";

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

/** Which files cannot be a receipt and why, in one text; empty when all can. */
export function refusedReceiptsText(files: readonly Pick<File, "name" | "size">[]): string {
  return [...Map.groupBy(files, receiptRefusal)]
    .flatMap(([refusal, refused]) =>
      refusal ? [t(refusal, { names: refused.map(({ name }) => name).join(", ") })] : [],
    )
    .join(" ");
}

/** Says which files cannot be a receipt, in one toast, as a phone shows only the newest one. */
export function toastRefusedReceipts(files: readonly File[]): void {
  const text = refusedReceiptsText(files);
  // No wider than the toaster's own list, or the toast sits off centre.
  if (text)
    toast(text, { className: "wrap-anywhere", style: { maxWidth: "min(356px, 100vw - 2rem)" } });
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
