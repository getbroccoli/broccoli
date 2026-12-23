import type { DataTableSort } from "@getbroccoli/web-sdk/ui";

import { t } from "@/i18n";

import { documentAddedOn } from "./documentAddedOn";
import type { DocumentCategorySection, DocumentFolderRow, DocumentRow } from "./cache";
import { type ChosenDocumentFilter, isFiltering, matchesLabels } from "./documentFilter";
import { type DocumentPlace, folderBranch, folderPath, foldersIn } from "./folderTree";

/** One row of a section's table: a category at its root, a folder, or a document. */
export type FolderRow =
  | { kind: "category"; section: DocumentCategorySection }
  | { kind: "folder"; folder: DocumentFolderRow; section: DocumentCategorySection }
  | {
      kind: "document";
      document: DocumentRow;
      /** Where it is, as a search result names it: "Contract › Changes". */
      path: string;
    };

/** The ways a folder's documents sort; folders always come first, by name. */
export type FolderSortKey = "name" | "added" | "size";

/** What the table shows: the categories, one folder's contents, or search results. */
export type FolderView = {
  mode: "root" | "folder" | "search";
  /** The open category, if any. */
  section: DocumentCategorySection | undefined;
  /** The open folders, from the category's top level down; empty at its top level. */
  path: DocumentFolderRow[];
  rows: FolderRow[];
};

type ViewInput = {
  sections: readonly DocumentCategorySection[];
  place: DocumentPlace;
  /** Matches document names containing it, ignoring case; blank lists the open place. */
  query: string;
  /** Keeps only documents with these labels; like a search, it looks below the open place. */
  filter?: ChosenDocumentFilter;
  /** Searches every category, not just the open folder and those below it. */
  everywhere: boolean;
  sort: DataTableSort<FolderSortKey>;
};

/** The section of a company that keeps documents without categories, whose category stays unnamed. */
export function uncategorized(
  sections: readonly DocumentCategorySection[],
): DocumentCategorySection | undefined {
  return sections.length === 1 && sections[0]?.category.general ? sections[0] : undefined;
}

/**
 * The rows for a place, or for a search from it; a place that is gone shows the root, which
 * without categories is the top level of the folders.
 */
export function folderView({
  sections,
  place,
  query,
  filter = {},
  everywhere,
  sort,
}: ViewInput): FolderView {
  const section =
    sections.find(({ category }) => category.key === place.category) ?? uncategorized(sections);
  const path = section ? folderPath(section.folders, place.folder) : [];
  const folderId = path.at(-1)?.id ?? null;
  const needle = query.trim().toLowerCase();
  if (needle || isFiltering(filter)) {
    const searched = section && !everywhere ? [section] : sections;
    const branch = !everywhere && folderId ? folderBranch(section?.folders ?? [], folderId) : null;
    const rows = searched.flatMap((each) => {
      return each.documents
        .filter(({ name }) => name.toLowerCase().includes(needle))
        .filter((document) => matchesLabels(document, filter))
        .filter(({ folderId: inFolder }) => !branch || (inFolder !== null && branch.has(inFolder)))
        .map((document) => documentRow(document, placePath(each, document.folderId)));
    });
    return { mode: "search", section, path, rows: sortDocuments(rows, sort) };
  }
  if (!section) {
    return {
      mode: "root",
      section,
      path,
      rows: sections.map((each) => ({ kind: "category", section: each })),
    };
  }
  const folders = foldersIn(section.folders, folderId).map((folder): FolderRow => ({
    kind: "folder",
    folder,
    section,
  }));
  const documents = section.documents
    .filter((document) => document.folderId === folderId)
    .map((document) => documentRow(document, ""));
  return { mode: "folder", section, path, rows: [...folders, ...sortDocuments(documents, sort)] };
}

/** How many documents a folder and the folders below it hold. */
export function documentsInFolder(section: DocumentCategorySection, folderId: string): number {
  const branch = folderBranch(section.folders, folderId);
  return section.documents.filter((document) => document.folderId && branch.has(document.folderId))
    .length;
}

/** The day a category's newest document came, or null when it holds none. */
export function categoryLastAdded(section: DocumentCategorySection): string | null {
  const newest = section.documents.reduce<string | null>(
    (latest, { addedAt }) => (latest && latest > addedAt ? latest : addedAt),
    null,
  );
  return newest && documentAddedOn(newest);
}

/** "2 folders · 5 documents", leaving out a kind there is none of when the other is there. */
export function contentsText(folders: number, documents: number): string {
  const parts = [
    folders > 0 || documents === 0 ? foldersText(folders) : null,
    documents > 0 || folders === 0 ? documentsText(documents) : null,
  ];
  return parts.filter(Boolean).join(" · ");
}

/** The footer: how many categories, results and where they were looked for, or folders and documents the table lists. */
export function folderSummary({ mode, rows }: FolderView, searched: string): string {
  const count = rows.length;
  if (mode === "root") {
    return count === 1
      ? t("documents.folders.categoriesOne")
      : t("documents.folders.categories", { count: String(count) });
  }
  if (mode === "search") {
    return count === 1
      ? t("documents.folders.resultsOne", { place: searched })
      : t("documents.folders.results", { count: String(count), place: searched });
  }
  const folders = rows.filter(({ kind }) => kind === "folder").length;
  return contentsText(folders, count - folders);
}

function foldersText(count: number): string {
  return count === 1
    ? t("documents.folders.foldersOne")
    : t("documents.folders.folders", { count: String(count) });
}

export function documentsText(count: number): string {
  return count === 1
    ? t("documents.folders.documentsOne")
    : t("documents.folders.documentsCount", { count: String(count) });
}

function documentRow(document: DocumentRow, path: string): FolderRow {
  return { kind: "document", document, path };
}

/**
 * "Contract › Changes": the category and the folders down to the one a document is in. Without
 * categories only the folders, so nothing at the top level.
 */
export function placePath(section: DocumentCategorySection, folderId: string | null): string {
  const folders = folderPath(section.folders, folderId ?? undefined);
  const { general, name: category } = section.category;
  return [...(general ? [] : [category]), ...folders.map(({ name }) => name)].join(" › ");
}

function sortDocuments(rows: FolderRow[], { key, direction }: DataTableSort<FolderSortKey>) {
  const sign = direction === "asc" ? 1 : -1;
  return rows.toSorted((one, other) => {
    if (one.kind !== "document" || other.kind !== "document") return 0;
    const [a, b] = [one.document, other.document];
    const order =
      key === "size"
        ? a.sizeBytes - b.sizeBytes
        : key === "added"
          ? a.addedAt.localeCompare(b.addedAt)
          : a.name.localeCompare(b.name);
    return sign * order;
  });
}
