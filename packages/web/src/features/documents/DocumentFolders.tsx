import { FolderOpen, FolderPlus, MagnifyingGlass, WarningCircle } from "@phosphor-icons/react";
import { useState } from "react";
import {
  Button,
  DataTable,
  type DataTableSort,
  type FilterChip,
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
import type { DocumentPlace } from "./folderTree";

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
  place: DocumentPlace;
  onPlaceChange: (place: DocumentPlace) => void;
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
  const { employee, sections, place, label } = props;
  const [query, setQuery] = useState("");
  const [chips, setChips] = useState<FilterChip[]>([]);
  const [everywhere, setEverywhere] = useState(false);
  const [sort, setSort] = useState(BY_NAME);
  // The files the open Add dialog starts with, none from its button; null while it is closed.
  const [adding, setAdding] = useState<readonly File[] | null>(null);
  const [naming, setNaming] = useState(false);
  const [previewId, setPreviewId] = useState<string | null>(null);
  const filter = documentFilterOf(chips);
  const view = folderView({ sections: sections ?? [], place, query, filter, everywhere, sort });
  const { mode, section, category } = view;
  const folder = view.path.at(-1);
  // Without categories the root is the top level of the folders, named as the section is.
  const placeName = folder?.name ?? category?.name ?? label;
  const canAdd = (sections ?? []).some((listed) => listed.canAdd);

  const clearSearch = () => {
    setQuery("");
    setChips([]);
  };
  const go = (next: DocumentPlace) => {
    clearSearch();
    setEverywhere(false);
    props.onPlaceChange(next);
  };
  const open = (row: FolderRow) => {
    if (row.kind === "document") setPreviewId(row.document.id);
    else
      go({
        category: row.section.category.key,
        folder: row.kind === "folder" ? row.folder.id : undefined,
      });
  };
  const crumbs = breadcrumbOf(view, label, go, props.parent);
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
  const columns = folderColumns(mode, open, menu, showsVisibility);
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
              {t("documents.section.add")}
            </Button>
          )
        }
      />
    );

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
          isLoading={!sections && !props.failed}
          toolbar={(actions) => (
            <>
              <DocumentFilterBar
                query={query || undefined}
                onQueryChange={(next) => setQuery(next ?? "")}
                chips={chips}
                onChipsChange={setChips}
                trailing={actions}
              />
              {mode === "search" && (category || folder) && (
                <SearchScope place={placeName} everywhere={everywhere} onChange={setEverywhere} />
              )}
              <FolderBreadcrumb crumbs={crumbs} onBack={crumbs.at(-2)?.onOpen} />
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
                  {t("documents.section.add")}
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
          notice={props.failed ? <LoadFailed onRetry={props.onRetry} /> : undefined}
          summary={
            sections && view.rows.length > 0 && folderSummary(view, everywhere ? label : placeName)
          }
        />
      </DocumentDropArea>
      {adding && (
        <AddDocumentDialog
          employee={employee}
          sections={sections ?? []}
          place={place}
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

type NoMatchesProps = { query: string; filtered: boolean; onClear: () => void };

/** Says a search or its filters found nothing, and clears them. */
function NoMatches({ query, filtered, onClear }: NoMatchesProps) {
  return (
    <TableState
      icon={MagnifyingGlass}
      title={
        filtered ? t("documents.list.noFilterMatch") : t("documents.folders.noMatches", { query })
      }
      action={
        <Button variant="outline" size="sm" onClick={onClear}>
          {t(filtered ? "documents.list.clearFilters" : "documents.folders.clearSearch")}
        </Button>
      }
    />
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

function LoadFailed({ onRetry }: { onRetry: () => void }) {
  return (
    <TableState
      isError
      icon={WarningCircle}
      title={t("documents.section.error")}
      action={
        <Button variant="outline" size="sm" onClick={onRetry}>
          {t("documents.section.retry")}
        </Button>
      }
    />
  );
}
