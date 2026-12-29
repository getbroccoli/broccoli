import { FolderOpen, FolderPlus } from "@phosphor-icons/react";
import { useState } from "react";
import {
  Button,
  DataTable,
  type DataTableSort,
  SortMenu,
  TableState,
} from "@getbroccoli/web-sdk/ui";

import { t } from "@/i18n";

import { AddDocumentDialog } from "./AddDocumentDialog";
import type { DocumentCategorySection, DocumentSubject } from "./cache";
import { DocumentDropArea } from "./DocumentDropArea";
import { documentFilterOf, isFiltering } from "./documentFilter";
import { DocumentFilterBar } from "./DocumentFilterBar";
import { DocumentMenu } from "./DocumentMenu";
import { DocumentPreview } from "./DocumentPreview";
import { DocumentsLoadFailed } from "./DocumentsLoadFailed";
import { type Crumb, FolderBreadcrumb, SearchScope } from "./FolderBreadcrumb";
import { folderColumns } from "./folderColumns";
import { FolderMenu } from "./FolderMenu";
import { FolderNameDialog } from "./FolderNameDialog";
import {
  type FolderRow,
  type FolderSortKey,
  type FolderView,
  folderSummary,
  folderView,
  placePath,
} from "./folderRows";
import { type DocumentPlace, type FolderLocation, SECTION_ROOT } from "./folderTree";
import { NoMatches } from "./NoMatches";
import { useDocumentsBulk } from "./useDocumentsBulk";
import { useVisibilityText } from "./useVisibilityText";

type Props = {
  /** The employee whose documents these are, or null for the company's. */
  employee: DocumentSubject;
  /** Undefined while the first answer loads. */
  sections: readonly DocumentCategorySection[] | undefined;
  failed: boolean;
  onRetry: () => void;
  /** The section's accessible name, and the breadcrumb's first step. */
  label: string;
  /** What the root says when it lists no category. */
  empty: string;
  location: FolderLocation;
  /** `replace` keeps the browser's Back on the place before, as while typing a search. */
  onLocationChange: (patch: Partial<FolderLocation>, replace: boolean) => void;
  /** A step before the section's root, such as People before a person's folders. */
  parent?: { label: string; onOpen: () => void };
  /** Runs once an add stored documents, so the section reads the list again. */
  onAdded: () => void;
};

const BY_NAME: DataTableSort<FolderSortKey> = { key: "name", direction: "asc" };

/**
 * A section's documents as folders and files: its categories at the root, a category's or a
 * folder's subfolders then documents, and search results with where each one is.
 */
export function DocumentFolders(props: Props) {
  const { employee, sections, location, onLocationChange, label } = props;
  const { q: query = "", filter: chips, everywhere } = location;
  const [sort, setSort] = useState(BY_NAME);
  // The files the open Add dialog starts with, none from its button; null while it is closed.
  const [adding, setAdding] = useState<readonly File[] | null>(null);
  const [naming, setNaming] = useState(false);
  const [previewId, setPreviewId] = useState<string | null>(null);
  const visibilityText = useVisibilityText(employee);
  const filter = documentFilterOf(chips);
  const view = folderView({
    sections: sections ?? [],
    place: location,
    query,
    filter,
    everywhere,
    sort,
  });
  const { mode, section, category } = view;
  const folder = view.path.at(-1);
  // Without categories the root is the top level of the folders, named as the section is.
  const placeName = folder?.name ?? category?.name ?? label;
  const bulk = useDocumentsBulk(view.rows, (row) =>
    row.kind === "document" ? { employee, document: row.document } : null,
  );
  const canAdd = (sections ?? []).some((listed) => listed.canAdd);

  const clearSearch = () => onLocationChange({ ...SECTION_ROOT, q: undefined }, true);
  // Every key, so a place higher up clears what it leaves out.
  const go = ({ category, folder }: DocumentPlace) =>
    onLocationChange({ ...SECTION_ROOT, q: undefined, category, folder }, false);
  const open = (row: FolderRow) => {
    if (row.kind === "document") setPreviewId(row.document.id);
    else go(placeOf(row));
  };
  const showsVisibility = (section ? [section] : (sections ?? [])).some(
    ({ canChooseVisibility }) => canChooseVisibility,
  );
  const menu = (row: FolderRow) =>
    row.kind === "folder" ? (
      <FolderMenu
        sections={sections ?? []}
        section={row.section}
        folder={row.folder}
        onOpen={() => open(row)}
      />
    ) : (
      row.kind === "document" && (
        <DocumentMenu employee={employee} document={row.document} onOpen={() => open(row)} />
      )
    );
  const columns = folderColumns(mode, open, menu, showsVisibility ? visibilityText : undefined);
  const emptyState =
    mode === "search" ? (
      <NoMatches query={query.trim()} filtered={isFiltering(filter)} onClear={clearSearch} />
    ) : (
      <TableState
        icon={FolderOpen}
        title={
          mode === "root" || (!category && !folder)
            ? props.empty
            : t("documents.folders.emptyFolder", { place: placeName })
        }
        action={
          mode === "folder" &&
          section?.canAdd && (
            <Button variant="outline" size="sm" onClick={() => setAdding([])}>
              {t(employee ? "documents.section.add" : "documents.add.titleSeveral")}
            </Button>
          )
        }
      />
    );
  const breadcrumb = <FolderBreadcrumb crumbs={breadcrumbOf(view, label, go, props.parent)} />;

  return (
    <section aria-label={label}>
      <DocumentDropArea
        canAdd={canAdd}
        place={section?.canAdd ? placeName : undefined}
        onDrop={setAdding}
      >
        <DataTable
          columns={columns}
          rows={sections ? view.rows : undefined}
          getRowId={rowId}
          sort={sort}
          onSortChange={setSort}
          onRowClick={open}
          selection={bulk.selection}
          bulkBar={
            <>
              {bulk.bar}
              {breadcrumb}
            </>
          }
          isLoading={!sections && !props.failed}
          toolbar={(actions) => (
            <>
              <DocumentFilterBar
                query={query || undefined}
                onQueryChange={(q) => onLocationChange({ q }, true)}
                chips={chips}
                onChipsChange={(filter) => onLocationChange({ filter }, true)}
                trailing={actions}
              />
              {mode === "search" && (category || folder) && (
                <SearchScope
                  place={placeName}
                  everywhere={everywhere}
                  onChange={(next) => onLocationChange({ everywhere: next }, true)}
                />
              )}
              {breadcrumb}
            </>
          )}
          toolbarEnd={
            <div className="flex items-center gap-1.5">
              {section?.canAdd && mode === "folder" && (
                <Button size="xs" variant="outline" onClick={() => setNaming(true)}>
                  <FolderPlus />
                  {t("documents.folders.new")}
                </Button>
              )}
              {canAdd && (
                <Button size="xs" onClick={() => setAdding([])}>
                  {t(employee ? "documents.section.add" : "documents.add.titleSeveral")}
                </Button>
              )}
              {mode !== "root" && (
                <SortMenu
                  columns={columns.flatMap(({ sortKey, header }) =>
                    sortKey ? [{ sortKey, header }] : [],
                  )}
                  sort={sort}
                  onSortChange={setSort}
                />
              )}
            </div>
          }
          emptyState={emptyState}
          notice={props.failed ? <DocumentsLoadFailed onRetry={props.onRetry} /> : undefined}
          summary={
            sections && view.rows.length > 0 && folderSummary(view, everywhere ? label : placeName)
          }
        />
      </DocumentDropArea>
      {bulk.dialog}
      {adding && (
        <AddDocumentDialog
          employee={employee}
          sections={sections ?? []}
          place={location}
          dropped={adding}
          onAdded={props.onAdded}
          // An add that finishes late must not close a dialog opened after it.
          onClose={() => setAdding((current) => (current === adding ? null : current))}
        />
      )}
      {naming && section && (
        <FolderNameDialog
          create={{ employee, category: section.category, parent: folder }}
          place={folder?.name ?? category?.name}
          onClose={() => setNaming(false)}
        />
      )}
      <Preview
        employee={employee}
        sections={sections}
        label={label}
        documentId={previewId}
        onClose={() => setPreviewId(null)}
      />
    </section>
  );
}

/** The path from the section's root, or the step before it, down to the open folder. */
function breadcrumbOf(
  { section, category, path }: FolderView,
  label: string,
  go: (place: DocumentPlace) => void,
  parent: Props["parent"],
): Crumb[] {
  return [
    ...(parent ? [{ key: "parent", name: parent.label, onOpen: parent.onOpen }] : []),
    { key: "root", name: label, onOpen: () => go({}) },
    ...(category
      ? [{ key: "category", name: category.name, onOpen: () => go({ category: category.key }) }]
      : []),
    ...path.map(({ id, name }) => ({
      key: id,
      name,
      onOpen: () => go({ category: section?.category.key, folder: id }),
    })),
  ];
}

function placeOf(row: Exclude<FolderRow, { kind: "document" }>): DocumentPlace {
  return {
    category: row.section.category.key,
    folder: row.kind === "folder" ? row.folder.id : undefined,
  };
}

function rowId(row: FolderRow): string {
  if (row.kind === "document") return row.document.id;
  return row.kind === "folder" ? row.folder.id : row.section.category.key;
}

type PreviewProps = {
  employee: DocumentSubject;
  sections: readonly DocumentCategorySection[] | undefined;
  /** The section's name, which a file at the top level is in when there are no categories. */
  label: string;
  documentId: string | null;
  onClose: () => void;
};

/** The open document's preview with where it is; nothing when none is open or it is gone. */
function Preview({ employee, sections, label, documentId, onClose }: PreviewProps) {
  const section = sections?.find(({ documents }) => documents.some(({ id }) => id === documentId));
  const document = section?.documents.find(({ id }) => id === documentId);
  if (!sections || !section || !document) return null;
  return (
    <DocumentPreview
      employee={employee}
      document={document}
      path={placePath(sections, section, document.folderId) || label}
      onClose={onClose}
    />
  );
}
