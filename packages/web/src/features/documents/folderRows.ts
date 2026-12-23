import type { DataTableSort } from "@getbroccoli/web-sdk/ui";

import { t } from "@/i18n";

import { documentAddedOn } from "./documentAddedOn";
import type { DocumentCategorySection, DocumentFolderRow, DocumentRow } from "./cache";
import { type ChosenDocumentFilter, isFiltering, matchesLabels } from "./documentFilter";
import { type DocumentPlace, folderBranch, folderPath, foldersIn } from "./folderTree";

/** One row of a section's table: a category at its root, a folder, or a document. */
export type FolderRow =
  | { kind: "category"; section: DocumentCategorySection }
  | {
      kind: "folder";
      folder: DocumentFolderRow;
      section: DocumentCategorySection;
      /** The folder it is in, as a search result names it; empty when browsing. */
      path: string;
    }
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
  /** The open category as the page names it; none when documents are kept without categories. */
  category: DocumentCategorySection["category"] | undefined;
  /** The open folders, from the category's top level down; empty at its top level. */
  path: DocumentFolderRow[];
  rows: FolderRow[];
};

type ViewInput = {
  sections: readonly DocumentCategorySection[];
  place: DocumentPlace;
  /** Matches category, folder and document names containing it, ignoring case; blank lists the open place. */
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
  return sections.find(({ category }) => category.general);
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
  const unnamed = uncategorized(sections);
  const section = sections.find(({ category }) => category.key === place.category) ?? unnamed;
  const category = section === unnamed ? undefined : section?.category;
  const path = section ? folderPath(section.folders, place.folder) : [];
  const folderId = path.at(-1)?.id ?? null;
  const needle = query.trim().toLowerCase();
  if (needle || isFiltering(filter)) {
    const rows = searchRows(
      { sections, query: needle, filter, everywhere, sort },
      section,
      folderId,
    );
    return { mode: "search", section, category, path, rows };
  }
  if (!section) {
    return {
      mode: "root",
      section,
      category,
      path,
      rows: sections.map((each) => ({ kind: "category", section: each })),
    };
  }
  const folders = foldersIn(section.folders, folderId).map((folder) =>
    folderRow(folder, section, ""),
  );
  const documents = section.documents
    .filter((document) => document.folderId === folderId)
    .map((document) => documentRow(document, ""));
  const rows = [...folders, ...sortDocuments(documents, sort)];
  return { mode: "folder", section, category, path, rows };
}

/** The categories and folders by name, then the documents, that a search from the open place finds. */
function searchRows(
  { sections, query, filter = {}, everywhere, sort }: Omit<ViewInput, "place">,
  section: DocumentCategorySection | undefined,
  folderId: string | null,
): FolderRow[] {
  const searched = section && !everywhere ? [section] : sections;
  const branch = !everywhere && folderId ? folderBranch(section?.folders ?? [], folderId) : null;
  const matches = ({ name }: { name: string }) => name.toLowerCase().includes(query);
  // Categories and folders have no labels, so a filter leaves them out.
  const byName = isFiltering(filter) ? [] : searched;
  const unnamed = uncategorized(sections);
  const categories = byName
    .filter((each) => (everywhere || !section) && each !== unnamed && matches(each.category))
    .map((each): FolderRow => ({ kind: "category", section: each }));
  const folders = byName.flatMap((each) =>
    each.folders
      .filter(matches)
      .filter(({ id }) => !branch || (id !== folderId && branch.has(id)))
      .toSorted((one, other) => one.name.localeCompare(other.name))
      .map((folder) => folderRow(folder, each, placePath(sections, each, folder.parentId))),
  );
  const documents = searched.flatMap((each) =>
    each.documents
      .filter(matches)
      .filter((document) => matchesLabels(document, filter))
      .filter(({ folderId: inFolder }) => !branch || (inFolder !== null && branch.has(inFolder)))
      .map((document) => documentRow(document, placePath(sections, each, document.folderId))),
  );
  return [...categories, ...folders, ...sortDocuments(documents, sort)];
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
function contentsText(folders: number, documents: number): string {
  return contents(folders, documents).join(" · ");
}

/** "2 folders and 5 documents", as a sentence says it. */
export function contentsInWords(folders: number, documents: number): string {
  return AND.format(contents(folders, documents));
}

const AND = new Intl.ListFormat("en-GB", { type: "conjunction" });

function contents(folders: number, documents: number): string[] {
  return [
    ...(folders > 0 || documents === 0 ? [foldersText(folders)] : []),
    ...(documents > 0 || folders === 0 ? [documentsText(documents)] : []),
  ];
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

function folderRow(
  folder: DocumentFolderRow,
  section: DocumentCategorySection,
  path: string,
): FolderRow {
  return { kind: "folder", folder, section, path };
}

function documentRow(document: DocumentRow, path: string): FolderRow {
  return { kind: "document", document, path };
}

/**
 * "Contract › Changes": the category and the folders down to the one a document is in. Without
 * categories only the folders, so nothing at the top level.
 */
export function placePath(
  sections: readonly DocumentCategorySection[],
  section: DocumentCategorySection,
  folderId: string | null,
): string {
  const folders = folderPath(section.folders, folderId ?? undefined);
  const category = section === uncategorized(sections) ? [] : [section.category.name];
  return [...category, ...folders.map(({ name }) => name)].join(" › ");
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
