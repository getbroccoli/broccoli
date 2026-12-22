import { Folder } from "@phosphor-icons/react";
import type { ReactNode } from "react";
import { byteSizeText } from "@getbroccoli/web-sdk/format";
import { type DataTableColumn } from "@getbroccoli/web-sdk/ui";

import { t } from "@/i18n";

import { documentAddedOn } from "./documentAddedOn";
import {
  categoryLastAdded,
  documentsInFolder,
  type FolderRow,
  type FolderSortKey,
  type FolderView,
} from "./folderRows";
import { AddedBy, FolderNameCell, Muted } from "./FolderNameCell";

type Column = DataTableColumn<FolderRow, FolderSortKey>;

/** Columns that leave room for the name on a phone, where the row's meta line says them. */
export const WIDE_ONLY = "hidden sm:table-cell";

/** What the root says of each category: how many documents, and when the last came. */
const CATEGORY_COLUMNS: Column[] = [
  {
    id: "documents",
    header: t("documents.folders.documents"),
    className: `w-28 text-right tabular-nums ${WIDE_ONLY}`,
    cell: (row) =>
      row.kind === "category" && (
        <Muted
          when={row.section.documents.length === 0}
          text={String(row.section.documents.length)}
        />
      ),
  },
  {
    id: "lastAdded",
    header: t("documents.folders.lastAdded"),
    className: `w-32 tabular-nums ${WIDE_ONLY}`,
    cell: (row) => {
      const last = row.kind === "category" && categoryLastAdded(row.section);
      return <Muted when={!last} text={last || "—"} />;
    },
  },
];

/**
 * The table's columns for what it shows: Documents and Last added for the categories, who added a
 * file, when and its size inside a folder, and the Folder too for search results.
 */
export function folderColumns(
  mode: FolderView["mode"],
  open: (row: FolderRow) => void,
  menu: (row: FolderRow) => ReactNode,
): Column[] {
  const name: Column = {
    id: "name",
    header: t("documents.folders.name"),
    sortKey: mode === "root" ? undefined : "name",
    className: "min-w-48",
    cell: (row) => <FolderNameCell row={row} open={open} />,
  };
  if (mode === "root") return [name, ...CATEGORY_COLUMNS];
  return [
    name,
    ...(mode === "search"
      ? [
          {
            id: "folder",
            header: t("documents.folders.folder"),
            className: `w-48 ${WIDE_ONLY}`,
            cell: (row: FolderRow) =>
              row.kind === "document" && (
                <span className="flex min-w-0 items-center gap-2">
                  <Folder aria-hidden className="shrink-0 text-muted-foreground" />
                  <span className="truncate">{row.path}</span>
                </span>
              ),
          },
        ]
      : []),
    {
      id: "addedBy",
      header: t("documents.folders.addedBy"),
      className: `w-44 ${WIDE_ONLY}`,
      cell: (row) => row.kind === "document" && <AddedBy row={row} />,
    },
    {
      id: "added",
      header: t("documents.folders.addedOn"),
      sortKey: "added",
      className: `w-28 tabular-nums ${WIDE_ONLY}`,
      cell: (row) => row.kind === "document" && documentAddedOn(row.document.addedAt),
    },
    {
      id: "size",
      header: t("documents.folders.size"),
      sortKey: "size",
      className: `w-24 text-right tabular-nums ${WIDE_ONLY}`,
      cell: sizeText,
    },
    { id: "actions", header: "", className: "w-10", cell: menu },
  ];
}

function sizeText(row: FolderRow): string {
  if (row.kind === "document") return byteSizeText(row.document.sizeBytes);
  if (row.kind !== "folder") return "";
  const count = documentsInFolder(row.section, row.folder.id);
  return count === 1
    ? t("documents.folders.docsOne")
    : t("documents.folders.docs", { count: String(count) });
}
