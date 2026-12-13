import { LockSimple, Tray, WarningCircle } from "@phosphor-icons/react";
import { type ComponentRenderProps, useBoundProp } from "@json-render/react";
import { type RecordListProps } from "@getbroccoli/web-sdk/pages";
import { Button, DataTable, type DataTableSort, TableState } from "@getbroccoli/web-sdk/ui";
import { type ReactNode, useState } from "react";

import { t } from "@/i18n";

import { bulkScopeOf } from "./bulkAction";
import { FoldHeading } from "./FoldHeading";
import { foldTitleOf } from "./foldTitleOf";
import { fieldsOf, type ListRecordType } from "./listField";
import { RecordListBulkBar, RecordListPageCheck } from "./RecordListBulkBar";
import { RecordListControls } from "./RecordListControls";
import { recordListColumns } from "./recordListColumns";
import { type ListRow, RecordListRows } from "./RecordListRows";
import { RowCheck } from "./RowCheck";
import { useTabRowCount } from "./tabRows";
import { useLinkedLabels } from "./useLinkedLabels";
import { useRecordList } from "./useRecordList";
import { withCreatedBy } from "./usePageRecord";
import { useRecordListBulk } from "./useRecordListBulk";

type Row = ListRow;

const NO_SORT = { key: "", direction: "asc" } as const;

/**
 * A table of a record type's records as the viewer may read them, filtered and ordered on the
 * server; on a narrow screen, rows. A viewer without any read grant on the type sees that the list
 * is not theirs to see. With a `selection` or a `select` event, a row pick writes the row's id, or
 * its `selectionField` value, to the selection, then gives `select`. With `fold`, the list starts
 * folded under its title and row count, and shows nothing when it has no rows. With `change`
 * bound to `saveField`, the viewer changes a row's choice, person, date and checkbox cells in
 * place, each field they may change; narrow-screen rows stay read-only.
 */
export function RecordListPart({
  element,
  bindings,
  on,
  slots,
}: ComponentRenderProps<RecordListProps>) {
  const { fold, checkField, selectionField, empty } = element.props;
  const [, select] = useBoundProp<string>(undefined, bindings?.selection);
  const selectEvent = on("select");
  const [, setCheck] = useBoundProp<{ id: string; value: boolean }>(
    undefined,
    bindings?.checkState,
  );
  const checkEvent = on("check");
  const changeEvent = on("change");
  const pick =
    bindings?.selection || selectEvent.bound
      ? ({ id, values }: Row) => {
          select(selectionField ? textOf(values[selectionField]) : id);
          selectEvent.emit();
        }
      : undefined;
  const [open, setOpen] = useState(false);
  const listState = useRecordList(
    element.props,
    Boolean(bindings?.checkState) || changeEvent.bound || Boolean(element.props.bulkSetFields),
  );
  const { types, type, query, after, setAfter, changeSearch, records, viewer } = listState;
  const { columns, sort } = query;
  const main = query.hasToolbar || query.views.length > 0;
  const hasFilterBar = Boolean(element.props.filterBar && type);
  const canFilter = viewer.canFilter;
  const showControls = main || hasFilterBar;
  const filtered = query.viewerFilter.length > 0 || viewer.chipFilters.length > 0;
  const connection = records.data?.records;
  const more = connection?.pageInfo.hasNextPage ?? false;
  // The first list of a tab counts it; it reports after each load.
  useTabRowCount(after === null ? connection?.edges.length : undefined, more, main || canFilter);
  const rows: Row[] | undefined = connection?.edges.map(({ node }) => ({
    id: node.id,
    title: node.title,
    values: withCreatedBy(node),
    canUpdate: node.access?.canUpdate,
    editableFields: node.access?.editableFields,
  }));
  const fields = columns.flatMap(
    (name) => fieldsOf(type).find((field) => field.name === name) ?? [],
  );
  const labels = useLinkedLabels(fields, rows);
  const refused = types.data && !type;
  const failed = (types.error && !types.data) || (records.error && !records.data);
  const checkLabel = type?.fields.find(({ name }) => name === checkField)?.label ?? "";
  const check =
    checkField === undefined
      ? undefined
      : (row: Row) => (
          <RowCheck
            checked={row.values[checkField] === true}
            label={t("processes.list.check", { field: checkLabel, title: row.title })}
            disabled={!bindings?.checkState || !row.canUpdate}
            onChange={(value) => {
              setCheck({ id: row.id, value });
              checkEvent.emit();
            }}
          />
        );

  const tableColumns = recordListColumns({
    fields,
    main,
    pick,
    check,
    changeEvent,
    titleField: type?.titleField,
    element,
    labels,
  });
  const shownRows = refused || failed ? [] : rows;
  const notice = listNotice({
    refused,
    failed,
    // The rows wait on the record type, so a failed type read is the one to try again.
    retry: () => void (types.error ? types.refetch() : records.refetch()),
  });
  const isLoading = records.loading && Boolean(records.data);
  const bulk = useRecordListBulk(
    element.props.bulkSelection,
    bindings?.bulkSelection,
    bulkScopeOf({
      recordType: element.props.recordType,
      filter: query.filter,
      chips: viewer.chipFilters,
    }),
    Boolean(notice) || !records.data || records.loading,
  );
  const selecting = bulk && bulk.selectedIds.size > 0;
  // A list with no rows on its first page says so in one line, without headers or an illustration.
  const noRows = !notice && after === null && records.data !== undefined && !rows?.length;
  const pager = connection && pagerOf(connection, after, setAfter);
  const foldedEmpty = fold && !notice && !rows?.length && after === null;
  const showEmptyFold = foldedEmpty && (query.views.length > 0 || filtered || canFilter);
  const showResults = !fold || (foldedEmpty ? showEmptyFold && noRows : open);
  const emptyList = (
    <EmptyRecordList
      title={filtered ? t("processes.list.noMatches") : (empty ?? t("processes.list.empty"))}
      actions={!selecting && !fold && slots?.actions}
    />
  );
  const list = (
    <>
      <div className="hidden md:block">
        <DataTable
          columns={tableColumns}
          rows={shownRows}
          getRowId={({ id }) => id}
          onRowClick={pick}
          selection={bulk}
          sort={sort ?? NO_SORT}
          onSortChange={(next) => changeSearch({ sort: nextSortOf(sort, next) })}
          isLoading={isLoading}
          // The empty line shows in place of the table, so the table has none of its own.
          emptyState={null}
          notice={notice}
          pager={pager}
        />
      </div>
      <RecordListRows
        className="md:hidden"
        rows={shownRows}
        fields={fields}
        labels={labels}
        check={bulk?.check ?? check}
        pageCheck={
          bulk && shownRows?.length ? <RecordListPageCheck bulk={bulk} rows={shownRows} /> : null
        }
        pick={pick}
        notice={notice}
        isLoading={isLoading}
        pager={pager}
      />
    </>
  );
  // A part that shows nothing renders nothing, so a page's side column keeps no empty box of its
  // own: an aside holding only this list is :empty and collapses.
  const showsControls = !selecting && Boolean(showControls || (!fold && !noRows && slots?.actions));
  if (!(fold && !foldedEmpty) && !selecting && !showsControls && !showResults) return null;
  return (
    <div className="grid grid-cols-1 gap-2">
      {fold && !foldedEmpty && (
        <FoldHeading
          title={
            notice || after !== null ? fold.title : foldTitleOf(fold.title, rows?.length ?? 0, more)
          }
          open={open}
          toggle={() => setOpen(!open)}
          actions={!selecting && slots?.actions}
        />
      )}
      {selecting && (
        <RecordListBulkBar
          bulk={bulk}
          setFields={rows && bulkSetOf(element.props, type, rows)}
          onChanged={() => void records.refetch()}
          actions={slots?.bulkActions}
        />
      )}
      {!selecting && (showControls || (!fold && !noRows && slots?.actions)) && (
        <RecordListControls
          list={listState}
          hidden={!showResults && !showEmptyFold}
          filterBar={hasFilterBar}
          reopen={foldedEmpty ? () => setOpen(true) : undefined}
          actions={!fold && !noRows && slots?.actions}
        />
      )}
      {showResults && (noRows ? emptyList : list)}
    </div>
  );
}

/** What a list's bulk bar sets: the fields its `bulkSetFields` name, as the record type describes them. */
function bulkSetOf(
  { recordType, bulkSetFields = [] }: RecordListProps,
  type: ListRecordType | undefined,
  rows: Row[],
) {
  const fields = bulkSetFields.flatMap((name) => fieldsOf(type).find((f) => f.name === name) ?? []);
  return { recordType, fields, rows };
}

function pagerOf(
  { pageInfo }: { pageInfo: { hasNextPage: boolean; endCursor?: string | null } },
  after: string | null,
  setAfter: (cursor: string | null) => void,
) {
  return {
    hasNextPage: pageInfo.hasNextPage,
    isFirstPage: after === null,
    onNext: pageInfo.endCursor ? () => setAfter(pageInfo.endCursor ?? null) : undefined,
    onFirst: () => setAfter(null),
  };
}

function EmptyRecordList({ title, actions }: { title: string; actions: ReactNode }) {
  return (
    <div className="rounded-xl border border-border bg-card">
      <TableState
        icon={Tray}
        title={title}
        action={
          actions && (
            <div className="flex flex-wrap justify-center gap-2 empty:hidden">{actions}</div>
          )
        }
      />
    </div>
  );
}

function nextSortOf(current: DataTableSort | undefined, { key, direction }: DataTableSort) {
  if (current?.key === key && current.direction === "desc") return undefined;
  return direction === "asc" ? key : `-${key}`;
}

function listNotice({
  refused,
  failed,
  retry,
}: {
  refused: boolean | undefined;
  failed: unknown;
  retry: () => void;
}) {
  if (refused) {
    return <TableState icon={LockSimple} title={t("processes.list.refused")} />;
  }
  if (!failed) return undefined;
  return (
    <TableState
      icon={WarningCircle}
      isError
      title={t("processes.list.loadFailed")}
      action={
        <Button variant="outline" size="sm" onClick={retry}>
          {t("processes.list.retry")}
        </Button>
      }
    />
  );
}

/** A field's value as a selection's text; empty when it is no text or number, so nothing opens. */
function textOf(value: unknown): string {
  return typeof value === "string" || typeof value === "number" ? String(value) : "";
}
