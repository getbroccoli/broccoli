import { NetworkStatus } from "@apollo/client";
import { LockSimple, Tray, WarningCircle } from "@phosphor-icons/react";
import { type ComponentRenderProps } from "@json-render/react";
import { type RecordListProps } from "@getbroccoli/web-sdk/pages";
import { Button, cn, type DataTableSort, TableState, TableToolbar } from "@getbroccoli/web-sdk/ui";
import { type ReactNode, useContext, useState } from "react";

import { t } from "@/i18n";

import { FoldHeading } from "./FoldHeading";
import { foldTitleOf } from "./foldTitleOf";
import { PageCall } from "./pageCall";
import { fieldsOf, type ListRecordType } from "./listField";
import { RecordListBulkBar } from "./RecordListBulkBar";
import { useImportSheet } from "./RecordImport";
import { RecordListData } from "./RecordListData";
import { RecordListViewsRow } from "./RecordListViewsRow";
import { recordListSearchActions } from "./recordListSearchActions";
import { recordListSearchNoticeOf } from "./recordListSearchNoticeOf";
import { canExportOf, plainListMenuShows } from "./plainListMenu";
import { recordListToolbar, reopeningList } from "./recordListToolbar";
import { useRowCheck, useRowPick } from "./rowControls";
import { recordListColumns } from "./recordListColumns";
import { searchHintOf } from "./searchHintOf";
import { useTabRowCount, viewerNarrowedList } from "./tabRows";
import { useLinkedLabels } from "./useLinkedLabels";
import { useRecordList } from "./useRecordList";
import { shownRowsOf } from "./recordListGroups";
import { useRecordListBulk } from "./useRecordListBulk";
import { useRecordListId } from "./useSavedRecordListView";
import { listViewWidthsId } from "./listViewLayout";

/** The bulk bar's box above the rows, where it is not in the table's card. */
const BULK_BAR_BOX =
  "flex min-h-[53px] flex-wrap items-center gap-3 rounded-xl bg-row-selected px-3 py-2.5";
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
  const changeEvent = on("change");
  const pick = useRowPick(bindings?.selection, selectionField, on("select"));
  const [open, setOpen] = useState(false);
  const listState = useRecordList(
    element.props,
    Boolean(bindings?.checkState) || changeEvent.bound || Boolean(element.props.bulkSetFields),
  );
  const { types, type, query, after, setAfter, changeSearch, viewer, resetPending, personal } =
    listState;
  const { listRead, connection, groupCount, more, total, tableGroups, rows, matching, pager } =
    shownRowsOf(listState, element.props.recordType);
  const { refresh: refreshPage } = useContext(PageCall);
  const listId = useRecordListId(element.props.recordType);
  const widths = widthsOfListView(listId, personal.enabled, query.view);
  const { columns, sort, hasToolbar } = query;
  const main = hasToolbar || query.views.length > 0;
  const hasFilterBar = Boolean(element.props.filterBar && type);
  const refused = types.data && !type;
  const ownControls = main || hasFilterBar || personal.canRestore;
  const filtered =
    Boolean(query.search) || query.viewerFilter.length > 0 || viewer.chipFilters.length > 0;
  // The first list of a tab counts it; it reports after each load.
  useTabRowCount(
    query.group ? groupCount : after === null ? connection?.edges.length : undefined,
    more,
    viewerNarrowedList(query, viewer),
    total,
    resetPending,
  );
  const imports = useImportSheet(type);
  const fields = columnsFieldsOf(columns, type);
  const labels = useLinkedLabels(fields, rows);
  const failed =
    (types.error && !types.data) ||
    (listRead.error && !listRead.data) ||
    Boolean(personal.viewsFailed);
  const check = useRowCheck(
    checkField,
    type?.fields.find(({ name }) => name === checkField)?.label ?? "",
    bindings?.checkState,
    on("check"),
  );

  const tableColumns = recordListColumns({
    fields,
    main,
    pick,
    check,
    changeEvent,
    titleField: type?.titleField,
    highlight: query.search,
    element,
    labels,
  });
  const shownRows = refused || failed ? [] : rows;
  const notice = listNotice({
    refused,
    failed,
    // The rows wait on the record type and views, so retry the read that failed first.
    retry: () => {
      if (types.error) void types.refetch();
      else if (personal.viewsFailed) personal.refetchViews();
      else void listRead.refetch();
    },
  });
  const summary = summaryOf(notice, total, type?.label, type?.labelPlural);
  const bulk = useRecordListBulk(
    element.props.bulkSelection,
    bindings?.bulkSelection,
    Boolean(notice) || !listRead.data || listRead.loading,
    matching,
  );
  const selecting = bulk && bulk.selectedIds.size > 0;
  const actions = recordListSearchActions(query, { setAfter, changeSearch: personal.showSearch });
  // A list with no rows on its first page says so in one line, without headers or an illustration.
  const noRows = hasNoRows(notice, after, listRead.data, tableGroups, rows);
  // A filter that matches nothing keeps the table, so the toolbar and the chip being typed stay put.
  const emptyLine = noRows && !filtered;
  const showControls = ownControls || plainListMenuShows(type, refused, emptyLine);
  const foldedEmpty = Boolean(
    fold && !notice && after === null && (tableGroups ? groupCount === 0 : !rows?.length),
  );
  const showEmptyFold = foldedEmpty && (query.views.length > 0 || filtered || viewer.canFilter);
  const showResults = !fold || (foldedEmpty ? showEmptyFold && noRows : open);
  const emptyList = (
    <EmptyRecordList
      title={empty ?? t("processes.list.empty")}
      actions={!selecting && !fold && slots?.actions}
    />
  );
  // The toolbar sits in the rows' card, and on a wide screen the bulk bar does too.
  // A folded list hides its rows while they reload, so its toolbar stays above them and keeps focus.
  const inCard = Boolean(!fold && showResults && !emptyLine);
  const shownList = reopeningList(listState, foldedEmpty ? () => setOpen(true) : undefined);
  const listActions = !fold && !emptyLine && slots?.actions;
  const toolbar =
    !selecting && showControls
      ? recordListToolbar({
          list: shownList,
          columns: tableColumns,
          filterBar: hasFilterBar,
          searchHint: searchHintOf(type?.fields ?? [], type?.titleField),
          searchPlaceholder: hasFilterBar ? searchPlaceholderOf(type) : undefined,
          recordType: canExportOf(type, refused) ? element.props.recordType : undefined,
          onImport: imports.open,
          // A list whose only control is the "…" menu keeps its buttons beside it.
          actions: !ownControls && listActions,
        })
      : undefined;
  const bulkBar = selecting && (
    <RecordListBulkBar
      bulk={bulk}
      setFields={bulkSetOf(element.props, type)}
      // The whole page reads again, so its other lists show the change too.
      onChanged={() => void (refreshPage ? refreshPage() : listRead.refetch())}
      actions={slots?.bulkActions}
    />
  );
  const rowsNotice = recordListSearchNoticeOf(notice, noRows, listState, actions);
  const list = (
    <RecordListData
      tableColumns={tableColumns}
      titleField={type?.titleField}
      highlight={query.search}
      widths={widths}
      browserRevision={personal.browserRevision}
      hasToolbar={hasToolbar}
      changeSearch={changeSearch}
      shownRows={shownRows}
      groups={refused || failed ? undefined : tableGroups}
      fields={fields}
      labels={labels}
      check={check}
      pick={pick}
      bulk={bulk}
      bulkBar={bulkBar}
      inCard={inCard}
      toolbar={toolbar}
      sort={sort ?? NO_SORT}
      onSortChange={(next) => changeSearch({ sort: nextSortOf(sort, next) })}
      // Rows read again after a live change keep their place, so only another query dims them.
      isLoading={listRead.networkStatus === NetworkStatus.setVariables && Boolean(listRead.data)}
      notice={rowsNotice}
      pager={pager}
      summary={summary}
    />
  );
  // A part that shows nothing renders nothing, so a page's side column keeps no empty box of its
  // own: an aside holding only this list is :empty and collapses.
  const showsControls = showResults || showEmptyFold;
  const showsToolbar = Boolean(toolbar) && showsControls;
  if (!(fold && !foldedEmpty) && !bulkBar && !showsToolbar && !showResults) return null;
  return (
    <div className="grid grid-cols-1 gap-3">
      {fold && !foldedEmpty && (
        <FoldHeading
          title={
            notice || after !== null
              ? fold.title
              : foldTitleOf(fold.title, groupCount ?? rows?.length ?? 0, more)
          }
          open={open}
          toggle={() => setOpen(!open)}
          actions={!selecting && slots?.actions}
        />
      )}
      {showsControls && (
        <RecordListViewsRow
          personal={shownList.personal}
          hasViews={query.views.length > 0}
          actions={(ownControls || !showControls) && listActions}
        />
      )}
      {bulkBar && <div className={cn(BULK_BAR_BOX, inCard && "md:hidden")}>{bulkBar}</div>}
      {toolbar && showsToolbar && !inCard && <TableToolbar {...toolbar} />}
      {showResults && (emptyLine ? emptyList : list)}
      {imports.sheet}
    </div>
  );
}

/** A filter bar's search placeholder, naming the records it searches. */
function searchPlaceholderOf(type: ListRecordType | undefined) {
  return type && t("filters.searchRecords", { records: type.labelPlural.toLowerCase() });
}

/** What a list's bulk bar sets: the fields its `bulkSetFields` name, as the record type describes them. */
function bulkSetOf(
  { recordType, bulkSetFields = [] }: RecordListProps,
  type: ListRecordType | undefined,
) {
  const fields = bulkSetFields.flatMap((name) => fieldsOf(type).find((f) => f.name === name) ?? []);
  return { recordType, fields };
}

function columnsFieldsOf(columns: readonly string[], type: ListRecordType | undefined) {
  return columns.flatMap((name) => fieldsOf(type).find((field) => field.name === name) ?? []);
}

function widthsOfListView(listId: string, personal: boolean, view: string | null) {
  return personal && view
    ? { columnWidthsId: listViewWidthsId(listId, view), columnWidthsFallbackId: listId }
    : { columnWidthsId: listId, columnWidthsFallbackId: undefined };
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

function summaryOf(
  notice: ReactNode,
  total: number | null | undefined,
  label: string | undefined,
  labelPlural: string | undefined,
): string | undefined {
  if (notice || total == null || total <= 0) return undefined;
  const name = total === 1 ? (label ?? "") : (labelPlural ?? "");
  return t("processes.list.total", {
    count: String(total),
    label: name.toLowerCase(),
  });
}

function hasNoRows(
  notice: ReactNode,
  after: string | null,
  data: unknown,
  tableGroups: readonly unknown[] | undefined,
  rows: readonly unknown[] | undefined,
): boolean {
  return (
    !notice &&
    after === null &&
    data !== undefined &&
    (tableGroups ? tableGroups.length === 0 : !rows?.length)
  );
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
