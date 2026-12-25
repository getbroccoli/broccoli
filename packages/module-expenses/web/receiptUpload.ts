import { MAX_ATTACHMENT_BYTES } from "@getbroccoli/web-sdk/records";
import { toast } from "sonner";

import { t } from "./i18n";

/** The files a receipt can be, as a file input takes them. */
export const RECEIPT_TYPES = "application/pdf,image/jpeg,image/png,image/heic";

/** Why a file cannot be a receipt, as its message; null when it can. The server names files by extension too. */
export function receiptRefusal({ name, size }: Pick<File, "name" | "size">) {
  if (!/\.(pdf|jpe?g|png|heic)$/i.test(name.trim())) return "expenses.notReceiptFile";
  if (size === 0) return "expenses.receiptEmpty";
  return size > MAX_ATTACHMENT_BYTES ? "expenses.receiptTooLarge" : null;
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
