import { File, WarningCircle } from "@phosphor-icons/react";
import { Link } from "@tanstack/react-router";
import { useState } from "react";
import {
  Button,
  DataTable,
  type DataTableColumn,
  TableSearchField,
  TableState,
} from "@getbroccoli/web-sdk/ui";

import type { DocumentListQuery } from "@/__generated__/graphql";
import { t } from "@/i18n";
import { SEARCH_MAX_LENGTH, useListPage } from "@/lib/listPage";

import { documentAddedOn } from "./documentAddedOn";
import { PeopleViewSwitch } from "./DocumentPeople";
import { DocumentPreview } from "./DocumentPreview";
import type { DocumentsListSearch } from "./documentsListSearch";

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
  const preview = list.rows?.find(({ id }) => id === previewId);

  const columns: DataTableColumn<ListedDocument>[] = [
    {
      id: "employee",
      header: t("documents.list.employee"),
      className: "w-36 min-w-32 max-w-48",
      cell: ({ employee }) =>
        employee && (
          <Link
            to="/people/$employeeId"
            params={{ employeeId: employee.id }}
            className="truncate font-medium hover:underline"
          >{`${employee.firstName} ${employee.lastName}`}</Link>
        ),
    },
    {
      id: "category",
      header: t("documents.list.category"),
      className: "w-40",
      cell: ({ category }) => category.name,
    },
    {
      id: "name",
      header: t("documents.list.name"),
      className: "min-w-40",
      cell: (document) =>
        // A document named without its employee can still be listed, but not previewed: its menu
        // names the employee and its file is theirs.
        document.employee ? (
          <button
            type="button"
            title={document.name}
            onClick={() => setPreviewId(document.id)}
            className="min-w-0 max-w-full truncate text-left font-medium underline underline-offset-4 outline-none focus-visible:ring-3 focus-visible:ring-ring/50"
          >
            {document.name}
          </button>
        ) : (
          <span className="block truncate font-medium">{document.name}</span>
        ),
    },
    {
      id: "added",
      header: t("documents.list.added"),
      className: "w-24 tabular-nums",
      cell: ({ addedAt }) => documentAddedOn(addedAt) ?? "",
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
          <div className="flex min-w-0 flex-wrap items-center gap-2">
            <PeopleViewSwitch search={search} writeSearch={writeSearch} />
            <TableSearchField
              query={search.q}
              onQueryChange={list.changeQuery}
              label={t("documents.list.search")}
              placeholder={t("documents.list.search")}
              maxLength={SEARCH_MAX_LENGTH}
            />
            <label className="flex h-7 min-w-0 items-center gap-1.5 rounded-sm border border-input bg-background px-2 text-[12.5px] focus-within:ring-2 focus-within:ring-ring focus-within:outline-none">
              <span className="shrink-0 text-muted-foreground">{t("documents.list.category")}</span>
              <select
                aria-label={t("documents.list.category")}
                className="min-w-0 flex-1 truncate bg-transparent font-semibold focus-visible:outline-none"
                value={search.category ?? ""}
                onChange={(event) =>
                  writeSearch({ category: event.target.value || undefined, after: undefined }, true)
                }
              >
                <option value="">{t("documents.list.allCategories")}</option>
                {categories.map(({ key, name }) => (
                  <option key={key} value={key}>
                    {name}
                  </option>
                ))}
              </select>
            </label>
          </div>
        }
        emptyState={<TableState icon={File} title={t("documents.list.empty")} />}
        notice={list.error ? errorNotice(onRetry) : undefined}
        pager={list.pager}
      />
      {preview?.employee && (
        <DocumentPreview
          employee={preview.employee}
          document={preview}
          onClose={() => setPreviewId(null)}
        />
      )}
    </>
  );
}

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
