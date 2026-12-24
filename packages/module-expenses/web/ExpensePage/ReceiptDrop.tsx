import { Button } from "@getbroccoli/web-sdk/ui";
import { type DragEvent, useRef, useState } from "react";
import { toast } from "sonner";

import { t } from "../i18n";
import { receiptRefusal, RECEIPT_TYPES } from "../receiptUpload";

type Props = {
  reading: boolean;
  busy: boolean;
  onFile: (file: File) => void;
  onSkip: () => void;
};

/** Where a receipt is dropped, or the note while Broccoli is still reading it. */
export function ReceiptDrop({ reading, busy, onFile, onSkip }: Props) {
  const input = useRef<HTMLInputElement>(null);
  const [dragging, setDragging] = useState(false);
  const take = (file: File | undefined) => {
    if (!file || busy) return;
    const refusal = receiptRefusal(file);
    if (refusal) toast(t(refusal, { name: file.name }));
    else onFile(file);
  };

  if (reading) {
    return (
      <div className="flex flex-col gap-1 rounded-xl border border-dashed border-border bg-muted/40 px-6 py-8 text-center">
        <p className="text-sm font-medium">{t("expense.readingReceipt")}</p>
        <p className="text-sm text-muted-foreground">{t("expense.readingHelp")}</p>
      </div>
    );
  }

  return (
    <div
      onDragOver={(event: DragEvent) => {
        event.preventDefault();
        setDragging(true);
      }}
      onDragLeave={() => setDragging(false)}
      onDrop={(event: DragEvent) => {
        event.preventDefault();
        setDragging(false);
        take(event.dataTransfer.files[0]);
      }}
      className={`flex flex-col items-center gap-3 rounded-xl border border-dashed px-6 py-8 text-center ${dragging ? "border-foreground bg-muted/60" : "border-border bg-muted/40"}`}
    >
      <input
        ref={input}
        type="file"
        accept={RECEIPT_TYPES}
        className="sr-only"
        aria-label={t("expense.chooseFile")}
        onChange={(event) => {
          take(event.target.files?.[0]);
          event.target.value = "";
        }}
      />
      <p className="text-sm font-medium">{t("expense.dropReceipt")}</p>
      <div className="flex flex-wrap justify-center gap-2">
        <Button
          type="button"
          size="sm"
          variant="outline"
          disabled={busy}
          onClick={() => input.current?.click()}
        >
          {t("expense.chooseFile")}
        </Button>
        <Button type="button" size="sm" variant="ghost" disabled={busy} onClick={onSkip}>
          {t("expense.noReceipt")}
        </Button>
      </div>
      <p className="text-sm text-muted-foreground">{t("expense.scanHelp")}</p>
    </div>
  );
}
