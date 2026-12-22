import { Folder, Lock } from "@phosphor-icons/react";
import { Avatar } from "@getbroccoli/web-sdk/people";
import { StatusPill } from "@getbroccoli/web-sdk/ui";

import { t } from "@/i18n";

import { documentAddedOn } from "./documentAddedOn";
import { DocumentFileIcon } from "./DocumentFileIcon";
import { categoryLastAdded, documentsInFolder, documentsText, type FolderRow } from "./folderRows";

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
        <p className="truncate text-xs text-muted-foreground sm:hidden">{meta}</p>
      </div>
      {row.kind === "category" && row.section.category.sensitive && (
        <StatusPill tone="NEUTRAL" className="gap-1">
          <Lock aria-hidden size={11} />
          {t("documents.folders.sensitive")}
        </StatusPill>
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

/** A value, greyed when it says there is nothing, such as 0 or "—". */
export function Muted({ when, text }: { when: boolean; text: string }) {
  return when ? <span className="text-muted-foreground">{text}</span> : text;
}

/** A folder, or a file's type mark. */
function RowIcon({ row }: { row: FolderRow }) {
  if (row.kind === "document") return <DocumentFileIcon mimeType={row.document.mimeType} />;
  return <Folder aria-hidden size={18} className="shrink-0 text-muted-foreground" />;
}

function nameOf(row: Exclude<FolderRow, { kind: "document" }>): string {
  return row.kind === "category" ? row.section.category.name : row.folder.name;
}

/**
 * On a phone, the hidden columns: who added a file and when, or how many documents a folder holds
 * and, for a category, when the last came.
 */
function metaOf(row: FolderRow): string {
  if (row.kind === "document") {
    const { addedBy, addedAt } = row.document;
    const who = addedBy && `${addedBy.firstName} ${addedBy.lastName}`;
    return [row.path, who, documentAddedOn(addedAt)].filter(Boolean).join(" · ");
  }
  if (row.kind === "folder") return documentsText(documentsInFolder(row.section, row.folder.id));
  const last = categoryLastAdded(row.section);
  return [documentsText(row.section.documents.length), last].filter(Boolean).join(" · ");
}
