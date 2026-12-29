import type { TableMoreProps } from "@getbroccoli/web-sdk/ui";
import { Folder, MagnifyingGlass, UsersThree } from "@phosphor-icons/react";
import { Avatar } from "@getbroccoli/web-sdk/people";
import {
  Button,
  DataTable,
  type DataTableColumn,
  TableSearchField,
  TableState,
  Tabs,
  TabsList,
  TabsTab,
} from "@getbroccoli/web-sdk/ui";

import type { DocumentPeopleQuery } from "@/__generated__/graphql";
import { t } from "@/i18n";
import { SEARCH_MAX_LENGTH, ListCount, useListPage } from "@/lib/listPage";

import { documentAddedOn } from "./documentAddedOn";
import { DocumentsLoadFailed } from "./DocumentsLoadFailed";
import type { DocumentsListSearch } from "./documentsListSearch";
import { WIDE_ONLY } from "./folderColumns";

type PeopleConnection = NonNullable<DocumentPeopleQuery["documentList"]>["people"];

/** One person as By person lists them: how many of their documents the viewer reads, and when the last came. */
type DocumentPerson = PeopleConnection["edges"][number]["node"];

type Props = {
  more?: TableMoreProps;
  current: PeopleConnection | undefined;
  previous: PeopleConnection | undefined;
  error: unknown;
  loading: boolean;
  search: DocumentsListSearch;
  writeSearch: (patch: Partial<DocumentsListSearch>, replace: boolean) => void;
  onRetry: () => void;
};

/** The People tab's By person view: one folder per person, which opens their categories. */
export function DocumentPeople({
  more,
  current,
  previous,
  error,
  loading,
  search,
  writeSearch,
  onRetry,
}: Props) {
  const list = useListPage({ pagination: more, search, writeSearch, current, previous, error });
  const open = ({ employee }: DocumentPerson) =>
    employee && writeSearch({ employeeId: employee.id, q: undefined, after: undefined }, false);

  const query = search.q?.trim();

  const columns: DataTableColumn<DocumentPerson>[] = [
    {
      id: "person",
      header: t("documents.list.person"),
      className: "min-w-48",
      cell: (person) =>
        person.employee && (
          <span className="flex min-w-0 items-center gap-2.5">
            <Folder aria-hidden size={18} className="shrink-0 text-muted-foreground" />
            <Avatar
              url={null}
              firstName={person.employee.firstName}
              lastName={person.employee.lastName}
              className="size-6"
            />
            <button
              type="button"
              onClick={() => open(person)}
              className="min-w-0 truncate text-left font-medium outline-none hover:underline focus-visible:ring-3 focus-visible:ring-ring/50"
            >{`${person.employee.firstName} ${person.employee.lastName}`}</button>
          </span>
        ),
    },
    {
      id: "jobTitle",
      header: t("documents.list.jobTitle"),
      className: `w-48 ${WIDE_ONLY}`,
      cell: ({ employee }) => (
        <span className="block truncate text-muted-foreground">{employee?.jobTitle}</span>
      ),
    },
    {
      id: "documents",
      header: t("documents.folders.documents"),
      className: "w-28 text-right tabular-nums",
      cell: ({ documentCount }) => documentCount,
    },
    {
      id: "lastAdded",
      header: t("documents.folders.lastAdded"),
      className: `w-32 tabular-nums ${WIDE_ONLY}`,
      cell: ({ lastAddedAt }) => (lastAddedAt && documentAddedOn(lastAddedAt)) || "—",
    },
  ];

  return (
    <DataTable
      columns={columns}
      rows={list.rows}
      getRowId={(person) => person.employee?.id ?? ""}
      sort={BY_NAME}
      onSortChange={() => {}}
      onRowClick={open}
      isLoading={loading && current !== undefined}
      toolbar={
        <div className="flex min-w-0 flex-wrap items-center gap-2">
          <PeopleViewSwitch search={search} writeSearch={writeSearch} />
          <TableSearchField
            query={search.q}
            onQueryChange={list.changeQuery}
            label={t("documents.list.searchPeople")}
            placeholder={t("documents.list.searchPeople")}
            maxLength={SEARCH_MAX_LENGTH}
          />
          {!search.after && !list.error && current && (
            <ListCount
              loaded={current.edges.length}
              more={current.pageInfo.hasNextPage}
              label={t("people.person")}
              labelPlural={t("people.title")}
            />
          )}
        </div>
      }
      emptyState={
        query ? (
          <TableState
            icon={MagnifyingGlass}
            title={t("documents.list.noPeopleMatch", { query })}
            action={
              <Button variant="outline" size="sm" onClick={() => list.changeQuery("")}>
                {t("documents.folders.clearSearch")}
              </Button>
            }
          />
        ) : (
          <TableState icon={UsersThree} title={t("documents.list.noPeople")} />
        )
      }
      notice={list.error ? <DocumentsLoadFailed onRetry={onRetry} /> : undefined}
      {...list.pagination}
    />
  );
}

/** The server lists people by name, so no column sorts. */
const BY_NAME = { key: "person", direction: "asc" } as const;

/** By person or All documents, the People tab's two views. */
export function PeopleViewSwitch({ search, writeSearch }: Pick<Props, "search" | "writeSearch">) {
  return (
    <Tabs
      value={search.peopleView}
      onValueChange={(peopleView: DocumentsListSearch["peopleView"]) =>
        writeSearch({ peopleView, q: undefined, after: undefined, filter: [] }, false)
      }
    >
      <TabsList variant="segmented" aria-label={t("documents.page.people")}>
        <TabsTab value="people" variant="segmented">
          {t("documents.list.byPerson")}
        </TabsTab>
        <TabsTab value="documents" variant="segmented">
          {t("documents.list.allDocuments")}
        </TabsTab>
      </TabsList>
    </Tabs>
  );
}
