import { CheckCircle, CircleNotch, X } from "@phosphor-icons/react";
import { byteSizeText } from "@getbroccoli/web-sdk/format";
import { Button } from "@getbroccoli/web-sdk/ui";

import { t } from "@/i18n";

import { DocumentFileIcon } from "../DocumentFileIcon";

import type { ChosenFile } from "./addFiles";

type Props = {
  file: File;
  /** Why it was refused, in place of its size. */
  error: string | undefined;
  /** How far its upload is, in place of the remove button; absent while nothing is sent. */
  status: ChosenFile["status"] | undefined;
  onRemove: () => void;
};

/** One chosen file: its name, its size or why it was refused, and a remove button or its progress. */
export function FileCard({ file, error, status, onRemove }: Props) {
  return (
    <div
      className={`flex items-center gap-3 rounded-xl border px-3 py-2.5 ${error ? "border-destructive/40 bg-destructive/5" : "border-border bg-card"}`}
    >
      <DocumentFileIcon mimeType={file.type} size={20} />
      <div className="min-w-0 flex-1">
        <p className={`truncate text-sm font-medium ${error ? "text-destructive" : ""}`}>
          {file.name}
        </p>
        {error ? (
          <p role="alert" className="text-xs text-destructive">
            {error}
          </p>
        ) : (
          <p className="text-xs text-muted-foreground">{byteSizeText(file.size)}</p>
        )}
      </div>
      {status ? (
        !error && <FileStatus status={status} />
      ) : (
        <Button
          type="button"
          variant="ghost"
          size="icon-sm"
          aria-label={t("documents.add.removeNamed", { name: file.name })}
          onClick={onRemove}
        >
          <X />
        </Button>
      )}
    </div>
  );
}

function FileStatus({ status }: { status: ChosenFile["status"] }) {
  if (status === "adding") {
    return (
      <span className="flex shrink-0 items-center gap-1.5 text-[13px]">
        <CircleNotch size={16} aria-hidden className="motion-safe:animate-spin" />
        {t("documents.add.adding")}
      </span>
    );
  }
  return (
    <span className="flex shrink-0 items-center gap-1.5 text-[13px] text-muted-foreground">
      {status === "added" && <CheckCircle size={16} aria-hidden className="text-brand" />}
      {status === "added" ? t("documents.add.fileAdded") : t("documents.add.waiting")}
    </span>
  );
}
