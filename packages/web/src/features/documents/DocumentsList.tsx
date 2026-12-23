import { File, MagnifyingGlass, WarningCircle } from "@phosphor-icons/react";
import { useState } from "react";
import { Avatar } from "@getbroccoli/web-sdk/people";
import { Button, DataTable, type DataTableColumn, TableState } from "@getbroccoli/web-sdk/ui";

import type { DocumentListQuery } from "@/__generated__/graphql";
import { LabelChips } from "@/features/labels";
import { t } from "@/i18n";
import { useListPage } from "@/lib/listPage";

import { documentAddedOn } from "./documentAddedOn";
import { DocumentFilterBar } from "./DocumentFilterBar";
import { DocumentFileIcon } from "./DocumentFileIcon";
import { DocumentLabels } from "./DocumentLabels";
import { DocumentMenu } from "./DocumentMenu";
import { PeopleViewSwitch } from "./DocumentPeople";
import { DocumentPreview } from "./DocumentPreview";
import { NAME_COLUMN, WIDE_ONLY } from "./folderColumns";
import type { DocumentsListSearch } from "./documentsListSearch";
import { visibilityText } from "./visibility";

/** The People tab's answer: null when the viewer's grants reach no employee's documents but their own. */
type DocumentListAnswer = NonNullable<DocumentListQuery["documentList"]>;

/** One document as the People tab lists it, the employee it is about beside it. */
type ListedDocument = DocumentListAnswer["documents"]["edges"][number]["node"];

type Props = {
  /** The answer the URL's filters ask for; undefined until it returns. */
  current: DocumentListAnswer | undefined;
  /** The answer before the current one, shown while the current one loads. */
  previous: DocumentListAnswer | undefined;
  error: unknown;
  /** True while the current answer loads; rows already shown stay. */
  loading: boolean;
  search: DocumentsListSearch;
  writeSearch: (patch: Partial<DocumentsListSearch>, replace: boolean) => void;
  onRetry: () => void;
};

/** The People tab's All documents view: other employees' documents the viewer reads, filtered and paged through the URL. */
export function DocumentsList({
  current,
  previous,
  error,
  loading,
  search,
  writeSearch,
  onRetry,
}: Props) {
  const [previewId, setPreviewId] = useState<string | null>(null);
  const list = useListPage({
    search,
    writeSearch,
    current: current?.documents,
    previous: previous?.documents,
    error,
  });
  const categories = (current ?? previous)?.categories ?? [];
  // Without categories there is none to name, and every file has the same readers.
  const categorized = !categories.every(({ general }) => general);
  const query = search.q?.trim();
  const clear = () => writeSearch({ q: undefined, filter: [], after: undefined }, true);
  const emptyState = search.filter.length ? (
    <TableState
      icon={MagnifyingGlass}
      title={t("documents.list.noFilterMatch")}
      action={
        <Button variant="outline" size="sm" onClick={clear}>
          {t("documents.list.clearFilters")}
        </Button>
      }
    />
  ) : query ? (
    <TableState
      icon={MagnifyingGlass}
      title={t("documents.folders.noMatches", { query })}
      action={
        <Button variant="outline" size="sm" onClick={() => list.changeQuery("")}>
          {t("documents.folders.clearSearch")}
        </Button>
      }
    />
  ) : (
    <TableState icon={File} title={t("documents.list.empty")} />
  );
  const preview = list.rows?.find(({ id }) => id === previewId);

  const columns: DataTableColumn<ListedDocument>[] = [
    {
      id: "name",
      header: t("documents.list.name"),
      className: NAME_COLUMN,
      cell: (document) => (
        <NameCell document={document} categorized={categorized} onOpen={setPreviewId} />
      ),
    },
    {
      id: "employee",
      header: t("documents.list.person"),
      className: `w-48 ${WIDE_ONLY}`,
      cell: ({ employee }) =>
        employee && (
          <span className="flex min-w-0 items-center gap-2">
            <Avatar
              url={null}
              firstName={employee.firstName}
              lastName={employee.lastName}
              className="size-6"
            />
            <span className="truncate">{`${employee.firstName} ${employee.lastName}`}</span>
          </span>
        ),
    },
    ...(categorized ? CATEGORY_COLUMNS : []),
    {
      id: "labels",
      header: t("documents.list.labels"),
      className: `w-44 ${WIDE_ONLY}`,
      cell: (document) => <DocumentLabels document={document} />,
    },
    {
      id: "added",
      header: t("documents.list.added"),
      className: `w-28 tabular-nums ${WIDE_ONLY}`,
      cell: ({ addedAt }) => documentAddedOn(addedAt) ?? "",
    },
    {
      id: "actions",
      header: "",
      className: "w-10",
      cell: (document) =>
        document.employee && (
          <DocumentMenu
            employee={document.employee}
            document={document}
            onOpen={() => setPreviewId(document.id)}
          />
        ),
    },
  ];

  return (
    <>
      <DataTable
        columns={columns}
        rows={list.rows}
        getRowId={({ id }) => id}
        sort={NEWEST_FIRST}
        onSortChange={() => {}}
        isLoading={loading && current !== undefined}
        toolbar={
          <div className="flex min-w-0 flex-1 flex-wrap items-center gap-2">
            <PeopleViewSwitch search={search} writeSearch={writeSearch} />
            <DocumentFilterBar
              query={search.q}
              onQueryChange={(text) => list.changeQuery(text ?? "")}
              chips={search.filter}
              onChipsChange={(filter) => writeSearch({ filter, after: undefined }, true)}
              categories={categorized ? categories : undefined}
            />
          </div>
        }
        emptyState={emptyState}
        notice={list.error ? errorNotice(onRetry) : undefined}
        pager={list.pager}
      />
      {preview?.employee && (
        <DocumentPreview
          employee={preview.employee}
          document={preview}
          path={belongsTo(preview, categorized)}
          onClose={() => setPreviewId(null)}
        />
      )}
    </>
  );
}

/** What categories add to the list: each document's own, and who can see it. */
const CATEGORY_COLUMNS: DataTableColumn<ListedDocument>[] = [
  {
    id: "category",
    header: t("documents.list.category"),
    className: `w-40 ${WIDE_ONLY}`,
    cell: ({ category }) => category.name,
  },
  {
    id: "visibility",
    header: t("documents.visibility.label"),
    className: `w-48 ${WIDE_ONLY}`,
    cell: ({ visibility }) => (
      <span className="text-muted-foreground">{visibilityText(visibility)}</span>
    ),
  },
];

/** The People list sorts newest first on the server, so no column sorts. */
const NEWEST_FIRST = { key: "added", direction: "desc" } as const;

/** The table's load failure, with a retry of the read. */
function errorNotice(retry: () => void) {
  return (
    <TableState
      isError
      icon={WarningCircle}
      title={t("documents.section.error")}
      action={
        <Button variant="outline" size="sm" onClick={retry}>
          {t("documents.section.retry")}
        </Button>
      }
    />
  );
}

/** "Ana Silva · Contract": whose document it is and, with categories, which one it is in. */
function belongsTo({ employee, category }: ListedDocument, categorized: boolean): string {
  const person = employee && `${employee.firstName} ${employee.lastName}`;
  return [person, categorized && category.name].filter(Boolean).join(" · ");
}

/**
 * The file's icon and name, which opens the preview. A document named without its employee can still
 * be listed, but not previewed: its menu names the employee and its file is theirs.
 */
function NameCell({
  document,
  categorized,
  onOpen,
}: {
  document: ListedDocument;
  /** Whether the phone's line names the category. */
  categorized: boolean;
  onOpen: (id: string) => void;
}) {
  const { employee } = document;
  return (
    <div className="flex min-w-0 items-center gap-2.5">
      <DocumentFileIcon mimeType={document.mimeType} />
      <div className="min-w-0">
        {employee ? (
          <button
            type="button"
            title={document.name}
            onClick={() => onOpen(document.id)}
            className="block max-w-full truncate text-left font-medium outline-none hover:underline focus-visible:ring-3 focus-visible:ring-ring/50"
          >
            {document.name}
          </button>
        ) : (
          <span className="block truncate font-medium">{document.name}</span>
        )}
        <p className="text-xs whitespace-normal text-muted-foreground sm:hidden">
          {belongsTo(document, categorized)}
        </p>
        {document.labels.length > 0 && (
          <div className="mt-1 sm:hidden">
            <LabelChips ids={document.labels.map(({ id }) => id)} />
          </div>
        )}
      </div>
    </div>
  );
}
