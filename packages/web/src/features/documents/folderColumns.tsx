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
import { DocumentLabels } from "./DocumentLabels";
import { AddedBy, FolderNameCell, Muted } from "./FolderNameCell";
import { visibilityText } from "./visibility";

type Column = DataTableColumn<FolderRow, FolderSortKey>;

/** Columns that leave room for the name on a phone, where the row's meta line says them. */
export const WIDE_ONLY = "hidden sm:table-cell";

/** A name column that keeps to the screen on a phone, so the row's menu stays in reach. */
export const NAME_COLUMN = "w-full max-w-0 min-w-48 sm:w-auto sm:max-w-none";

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

const VISIBILITY_COLUMN: Column = {
  id: "visibility",
  header: t("documents.visibility.label"),
  className: `w-48 ${WIDE_ONLY}`,
  cell: (row) =>
    row.kind === "document" && (
      <span className="text-muted-foreground">{visibilityText(row.document.visibility)}</span>
    ),
};

const LABELS_COLUMN: Column = {
  id: "labels",
  header: t("documents.list.labels"),
  className: `w-44 ${WIDE_ONLY}`,
  cell: (row) => row.kind === "document" && <DocumentLabels document={row.document} />,
};

/**
 * The table's columns for what it shows: Documents and Last added for the categories, who added a
 * file, when and its size inside a folder, and the Folder too for search results. Who can see it
 * comes where the viewer chooses it per file.
 */
export function folderColumns(
  mode: FolderView["mode"],
  open: (row: FolderRow) => void,
  menu: (row: FolderRow) => ReactNode,
  showsVisibility: boolean,
): Column[] {
  const name: Column = {
    id: "name",
    header: t("documents.folders.name"),
    sortKey: mode === "root" ? undefined : "name",
    className: NAME_COLUMN,
    cell: (row) => <FolderNameCell row={row} open={open} showsVisibility={showsVisibility} />,
  };
  if (mode === "root") return [name, ...CATEGORY_COLUMNS];
  return [
    name,
    ...(mode === "search"
      ? [
          {
            id: "folder",
            header: t("documents.folders.folder"),
            className: `w-48 max-w-48 ${WIDE_ONLY}`,
            cell: (row: FolderRow) =>
              row.kind !== "category" &&
              row.path && (
                <span className="flex min-w-0 items-center gap-2">
                  <Folder aria-hidden className="shrink-0 text-muted-foreground" />
                  <span className="truncate" title={row.path}>
                    {row.path}
                  </span>
                </span>
              ),
          },
        ]
      : []),
    // Search has one column more: this one wraps, so the row's menu stays on screen.
    ...(showsVisibility
      ? [
          mode === "search"
            ? {
                ...VISIBILITY_COLUMN,
                className: `${VISIBILITY_COLUMN.className} whitespace-normal`,
              }
            : VISIBILITY_COLUMN,
        ]
      : []),
    LABELS_COLUMN,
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
  const count =
    row.kind === "folder"
      ? documentsInFolder(row.section, row.folder.id)
      : row.section.documents.length;
  return count === 1
    ? t("documents.folders.docsOne")
    : t("documents.folders.docs", { count: String(count) });
}
