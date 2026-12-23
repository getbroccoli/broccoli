import { Folder } from "@phosphor-icons/react";
import { Avatar } from "@getbroccoli/web-sdk/people";

import { LabelChips } from "@/features/labels";

import type { DocumentSubject } from "./cache";
import { documentAddedOn } from "./documentAddedOn";
import { DocumentFileIcon } from "./DocumentFileIcon";
import { categoryLastAdded, documentsInFolder, documentsText, type FolderRow } from "./folderRows";
import { SensitiveTag } from "./SensitiveTag";
import type { VisibilityText } from "./visibility";

type Props = {
  row: FolderRow;
  open: (row: FolderRow) => void;
  /** Says who can see each file, where the viewer chooses that. */
  visibilityText: VisibilityText | undefined;
};

/** The row's icon and name, which opens it; on a phone, the hidden columns as a line under it. */
export function FolderNameCell({ row, open, visibilityText }: Props) {
  const label = row.kind === "document" ? row.document.name : nameOf(row);
  const meta = metaOf(row, visibilityText);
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
        <p className="text-xs whitespace-normal text-muted-foreground sm:hidden">{meta}</p>
        {row.kind === "document" && row.document.labels.length > 0 && (
          <div className="mt-1 sm:hidden">
            <LabelChips ids={row.document.labels.map(({ id }) => id)} />
          </div>
        )}
      </div>
      {row.kind === "category" && row.section.category.sensitive && <SensitiveTag />}
    </div>
  );
}

/** A person's avatar and name, such as who added a file; nothing when there is none to name. */
export function Person({ person }: { person: NonNullable<DocumentSubject> | null }) {
  if (!person) return null;
  const { firstName, lastName } = person;
  return (
    <span className="flex min-w-0 items-center gap-2">
      <Avatar url={null} firstName={firstName} lastName={lastName} className="size-6" />
      <span className="truncate">{`${firstName} ${lastName}`}</span>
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
 * On a phone, the hidden columns: who added a file, when and who can see it, or how many documents a
 * folder holds and, for a category, when the last came.
 */
function metaOf(row: FolderRow, visibilityText: VisibilityText | undefined): string {
  if (row.kind === "document") {
    const { addedBy, addedAt, visibility } = row.document;
    const who = addedBy && `${addedBy.firstName} ${addedBy.lastName}`;
    const readers = visibilityText?.(visibility);
    return [row.path, who, documentAddedOn(addedAt), readers].filter(Boolean).join(" · ");
  }
  if (row.kind === "folder") {
    const count = documentsText(documentsInFolder(row.section, row.folder.id));
    return [row.path, count].filter(Boolean).join(" · ");
  }
  const last = categoryLastAdded(row.section);
  return [documentsText(row.section.documents.length), last].filter(Boolean).join(" · ");
}
