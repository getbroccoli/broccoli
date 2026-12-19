import { UploadSimple } from "@phosphor-icons/react";
import { type DragEvent, useRef, useState } from "react";
import { Button } from "@getbroccoli/web-sdk/ui";

import { t } from "@/i18n";

const ACCEPT =
  ".csv,.xlsx,text/csv,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet";

type Props = {
  /** The record type's singular label, in lower case. */
  label: string;
  /** What is happening now, such as reading the file; null when idle. */
  busy: string | null;
  onChoose: (file: File) => void;
};

/** Drop or choose one CSV or Excel file. */
export function ImportFileStep({ label, busy, onChoose }: Props) {
  const input = useRef<HTMLInputElement>(null);
  const [dragging, setDragging] = useState(false);
  const take = (file: File | undefined) => {
    if (file && !busy) onChoose(file);
  };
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
      className={`flex flex-col items-center gap-2 rounded-xl border-[1.5px] border-dashed px-6 py-10 text-center transition-colors ${dragging ? "border-brand bg-brand-soft/40" : "border-border bg-app-backdrop"}`}
    >
      <input
        ref={input}
        type="file"
        accept={ACCEPT}
        className="sr-only"
        tabIndex={-1}
        aria-label={t("records.import.choose")}
        onChange={(event) => {
          const chosen = event.target.files?.[0];
          event.target.value = "";
          take(chosen);
        }}
      />
      <span className="flex size-10 items-center justify-center rounded-xl bg-card shadow-[0_1px_2px_rgba(33,30,23,0.06)] ring-1 ring-border">
        <UploadSimple size={20} aria-hidden />
      </span>
      <p className="text-sm font-medium" role={busy ? "status" : undefined}>
        {busy ?? t("records.import.drop")}
      </p>
      <Button
        type="button"
        size="sm"
        variant="outline"
        disabled={Boolean(busy)}
        onClick={() => input.current?.click()}
      >
        {t("records.import.choose")}
      </Button>
      <p className="max-w-[46ch] text-[13px] text-muted-foreground">
        {t("records.import.fileHint", { label })}
      </p>
    </div>
  );
}
