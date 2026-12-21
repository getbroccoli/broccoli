import { FileDoc, FileImage, FilePdf, FileText, FileXls, Folder } from "@phosphor-icons/react";
import { byteSizeText } from "@getbroccoli/web-sdk/format";
import { Avatar } from "@getbroccoli/web-sdk/people";
import { StatusPill } from "@getbroccoli/web-sdk/ui";

import { t } from "@/i18n";

import { documentAddedOn } from "./documentAddedOn";
import { categoryLastAdded, type FolderRow } from "./folderRows";

/** The row's icon and name, which opens it; on a phone, the hidden columns as a line under it. */
export function FolderNameCell({ row, open }: { row: FolderRow; open: (row: FolderRow) => void }) {
  const label = row.kind === "document" ? row.document.name : nameOf(row);
  const meta = metaOf(row);
  return (
    <div className="flex min-w-0 items-center gap-2.5">
      <RowIcon row={row} />
      <div className="min-w-0">
        <button
          type="button"
          title={label}
          onClick={() => open(row)}
          className="block max-w-full truncate text-left font-medium outline-none hover:underline focus-visible:ring-3 focus-visible:ring-ring/50"
        >
          {label}
        </button>
        {meta && <p className="truncate text-xs text-muted-foreground sm:hidden">{meta}</p>}
      </div>
      {row.kind === "category" && row.section.category.sensitive && (
        <StatusPill tone="NEUTRAL">{t("documents.folders.sensitive")}</StatusPill>
      )}
    </div>
  );
}

export function AddedBy({ row }: { row: Extract<FolderRow, { kind: "document" }> }) {
  const { addedBy } = row.document;
  if (!addedBy) return null;
  return (
    <span className="flex min-w-0 items-center gap-2">
      <Avatar
        url={null}
        firstName={addedBy.firstName}
        lastName={addedBy.lastName}
        className="size-6"
      />
      <span className="truncate">{`${addedBy.firstName} ${addedBy.lastName}`}</span>
    </span>
  );
}

/** A folder, or a file's type mark in the colour file managers give it. */
function RowIcon({ row }: { row: FolderRow }) {
  const className = "shrink-0";
  if (row.kind !== "document") {
    return <Folder aria-hidden size={18} className={`${className} text-muted-foreground`} />;
  }
  const { mimeType } = row.document;
  if (mimeType === "application/pdf") {
    return <FilePdf aria-hidden size={18} className={`${className} text-red-600`} />;
  }
  if (mimeType.includes("spreadsheet")) {
    return <FileXls aria-hidden size={18} className={`${className} text-emerald-600`} />;
  }
  if (mimeType.includes("wordprocessing")) {
    return <FileDoc aria-hidden size={18} className={`${className} text-blue-600`} />;
  }
  if (mimeType.startsWith("image/")) {
    return <FileImage aria-hidden size={18} className={`${className} text-muted-foreground`} />;
  }
  return <FileText aria-hidden size={18} className={`${className} text-muted-foreground`} />;
}

function nameOf(row: Exclude<FolderRow, { kind: "document" }>): string {
  return row.kind === "category" ? row.section.category.name : row.folder.name;
}

/** On a phone: when a file was added and its size, or how many documents a folder holds. */
function metaOf(row: FolderRow): string | null {
  if (row.kind === "document") {
    return [row.path, documentAddedOn(row.document.addedAt), byteSizeText(row.document.sizeBytes)]
      .filter(Boolean)
      .join(" · ");
  }
  return row.kind === "category" ? categoryLastAdded(row.section) : null;
}
