import { FolderOpen, FolderPlus, MagnifyingGlass, WarningCircle } from "@phosphor-icons/react";
import { useState } from "react";
import {
  Button,
  DataTable,
  type DataTableSort,
  SortMenu,
  TableSearchField,
  TableState,
} from "@getbroccoli/web-sdk/ui";

import { t } from "@/i18n";
import { SEARCH_MAX_LENGTH } from "@/lib/listPage";

import { AddDocumentDialog } from "./AddDocumentDialog";
import type { DocumentCategorySection, DocumentSubject } from "./cache";
import { DocumentDropArea } from "./DocumentDropArea";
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
  /** The root search field's placeholder. */
  searchLabel: string;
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
  const [everywhere, setEverywhere] = useState(false);
  const [sort, setSort] = useState(BY_NAME);
  // The files the open Add dialog starts with, none from its button; null while it is closed.
  const [adding, setAdding] = useState<readonly File[] | null>(null);
  const [naming, setNaming] = useState(false);
  const [previewId, setPreviewId] = useState<string | null>(null);
  const view = folderView({ sections: sections ?? [], place, query, everywhere, sort });
  const { mode, section } = view;
  const folder = view.path.at(-1);
  const placeName = folder?.name ?? section?.category.name ?? label;
  const searchLabel = section
    ? t("documents.folders.searchIn", { place: placeName })
    : props.searchLabel;
  const addable = (sections ?? []).filter(({ canAdd }) => canAdd);

  const go = (next: DocumentPlace) => {
    setQuery("");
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
  const columns = folderColumns(mode, open, (row) =>
    row.kind === "folder" ? (
      <FolderMenu section={row.section} folder={row.folder} onOpen={() => open(row)} />
    ) : (
      row.kind === "document" && (
        <DocumentMenu employee={employee} document={row.document} onOpen={() => open(row)} />
      )
    ),
  );
  const emptyState =
    mode === "search" ? (
      <TableState
        icon={MagnifyingGlass}
        title={t("documents.folders.noMatches", { query: query.trim() })}
        action={
          <Button variant="outline" size="sm" onClick={() => setQuery("")}>
            {t("documents.folders.clearSearch")}
          </Button>
        }
      />
    ) : (
      <TableState
        icon={FolderOpen}
        title={
          mode === "root" ? props.empty : t("documents.folders.emptyFolder", { place: placeName })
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
        canAdd={addable.length > 0}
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
              <TableSearchField
                query={query}
                onQueryChange={(next) => setQuery(next ?? "")}
                maxLength={SEARCH_MAX_LENGTH}
                label={searchLabel}
                placeholder={searchLabel}
              />
              {query.trim() && section && (
                <SearchScope place={placeName} everywhere={everywhere} onChange={setEverywhere} />
              )}
              {actions}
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
              {addable.length > 0 && (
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
          sections={addable}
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
          onClose={() => setNaming(false)}
        />
      )}
      <Preview
        employee={employee}
        sections={sections}
        documentId={previewId}
        onClose={() => setPreviewId(null)}
      />
    </section>
  );
}

/** The path from the section's root, or the step before it, down to the open folder. */
function breadcrumbOf(
  { section, path }: FolderView,
  label: string,
  go: (place: DocumentPlace) => void,
  parent: Props["parent"],
): Crumb[] {
  const category = section?.category;
  return [
    ...(parent ? [{ key: "parent", name: parent.label, onOpen: parent.onOpen }] : []),
    { key: "root", name: label, onOpen: () => go({}) },
    ...(category
      ? [{ key: "category", name: category.name, onOpen: () => go({ category: category.key }) }]
      : []),
    ...path.map(({ id, name }) => ({
      key: id,
      name,
      onOpen: () => go({ category: category?.key, folder: id }),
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
  documentId: string | null;
  onClose: () => void;
};

/** The open document's preview with where it is; nothing when none is open or it is gone. */
function Preview({ employee, sections, documentId, onClose }: PreviewProps) {
  const section = sections?.find(({ documents }) => documents.some(({ id }) => id === documentId));
  const document = section?.documents.find(({ id }) => id === documentId);
  if (!section || !document) return null;
  return (
    <DocumentPreview
      employee={employee}
      document={document}
      path={placePath(section, document.folderId)}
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
