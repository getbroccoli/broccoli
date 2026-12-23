import { UploadSimple } from "@phosphor-icons/react";
import { useRef } from "react";
import { Button, Label } from "@getbroccoli/web-sdk/ui";

import { t } from "@/i18n";

import { documentUploadErrorText } from "../documentRefusal";

import type { ChosenFile } from "./addFiles";
import { FileCard } from "./FileCard";

type Props = {
  files: readonly ChosenFile[];
  /** Whether the dialog adds several files, so a refusal of any kind shows on its card. */
  several: boolean;
  /** Whether files are held over the dialog. */
  dragging: boolean;
  /** Whether the files are being sent, so the list cannot change. */
  adding: boolean;
  onChoose: (files: File[]) => void;
  onRemove: (index: number) => void;
};

/** The extensions an upload takes, as the server lists them. */
const ACCEPT = ".pdf,.png,.jpg,.jpeg,.heic,.docx,.xlsx,.txt";

/** The dialog's files: a dropzone with a Choose button, then a card for each chosen file. */
export function FilesField({ files, several, dragging, adding, onChoose, onRemove }: Props) {
  const input = useRef<HTMLInputElement>(null);
  return (
    <div className="flex flex-col gap-2">
      <Label htmlFor="document-file">
        {several ? t("documents.add.files") : t("documents.add.file")}
      </Label>
      <input
        ref={input}
        id="document-file"
        type="file"
        multiple
        accept={ACCEPT}
        className="sr-only"
        tabIndex={-1}
        disabled={adding}
        onChange={(event) => {
          // Resetting the value empties the live list, so the files are copied first.
          const chosen = Array.from(event.target.files ?? []);
          event.target.value = "";
          onChoose(chosen);
        }}
      />
      {files.length > 0 ? (
        <ul
          className={`subtle-scrollbar flex max-h-[300px] flex-col gap-2 overflow-y-auto rounded-xl ${dragging && !adding ? "outline-2 outline-offset-4 outline-brand" : ""}`}
        >
          {files.map(({ file, status, refusal }, index) => (
            <li key={index} ref={status === "adding" ? scrollIntoView : undefined}>
              <FileCard
                file={file}
                error={
                  refusal && (several || refusal.field === "file")
                    ? documentUploadErrorText(refusal.code)
                    : undefined
                }
                status={adding ? status : undefined}
                onRemove={() => onRemove(index)}
              />
            </li>
          ))}
        </ul>
      ) : (
        <div
          className={`flex flex-col items-center gap-2 rounded-xl border-[1.5px] border-dashed px-6 py-8 text-center transition-colors ${dragging ? "border-brand bg-brand-soft/40" : "border-border bg-app-backdrop"}`}
        >
          <span className="flex size-10 items-center justify-center rounded-xl bg-card shadow-[0_1px_2px_rgba(33,30,23,0.06)] ring-1 ring-border">
            <UploadSimple size={20} aria-hidden />
          </span>
          <p className="text-sm font-medium">{t("documents.add.drop")}</p>
          <Button type="button" size="sm" variant="outline" onClick={() => input.current?.click()}>
            {t("documents.add.choose")}
          </Button>
          <p className="text-[13px] text-muted-foreground">{t("documents.add.hint")}</p>
        </div>
      )}
      {files.length > 0 && !adding && (
        <Button
          type="button"
          size="sm"
          variant="outline"
          className="self-start"
          onClick={() => input.current?.click()}
        >
          {t("documents.add.more")}
        </Button>
      )}
    </div>
  );
}

/** Keeps the file being added in the visible part of a long list. */
function scrollIntoView(item: HTMLElement | null) {
  item?.scrollIntoView({ block: "nearest" });
}
