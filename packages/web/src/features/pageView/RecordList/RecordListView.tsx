import { LockSimple, Tray, UploadSimple, WarningCircle } from "@phosphor-icons/react";
import { type RecordListProps } from "@getbroccoli/web-sdk/pages";
import { Button, cn, type DataTableSort, TableState, TableToolbar } from "@getbroccoli/web-sdk/ui";
import { type ReactNode, useContext, useState } from "react";

import { useImportSheet } from "@/features/recordImport";
import { t } from "@/i18n";
import { ListCount } from "@/lib/listPage";

import { useIsDesktop } from "./useIsDesktop";
import { FoldHeading } from "./FoldHeading";
import { foldTitleOf } from "../foldTitleOf";
import { PageCall } from "../pageCall";
import { fieldsOf, type ListRecordType } from "../listField";
import { RecordListBulkBar } from "./RecordListBulkBar";
import { RecordListData } from "./RecordListData";
import { RecordListViewsRow } from "./RecordListViewsRow";
import { recordListSearchActions } from "./recordListSearchActions";
import { recordListSearchNoticeOf } from "./recordListSearchNoticeOf";
import { plainListMenuShows } from "./plainListMenu";
import { recordListToolbar, reopeningList } from "./recordListToolbar";
import { exportFieldsOf, type OwnColumn, type RowCells, useRowsShown } from "./ownCells";
import { rowCheckOf, type RowPick } from "./rowControls";
import { type CellEdit, recordListColumns } from "./recordListColumns";
import { searchHintOf } from "./searchHintOf";
import { useTabRowCount, viewerNarrowedList } from "../tabRows";
import { useLinkedLabels } from "../useLinkedLabels";
import { hasFilterBar } from "./listQueryOf";
import { useRecordList } from "./useRecordList";
import { shownRowsOf } from "./recordListGroups";
import { type RowSelection, useRecordListBulk } from "./useRecordListBulk";
import { useRecordListExports } from "./useRecordListExports";
import { useRecordListId } from "./useSavedRecordListView";
import { listViewWidthsId } from "./listViewLayout";
import { viewEmptyTextOf } from "./viewEmptyText";

/** The bulk bar's box above the rows, where it is not in the table's card. */
const BULK_BAR_BOX =
  "under-page-header flex min-h-[53px] flex-wrap items-center gap-3 rounded-xl bg-row-selected px-3 py-2.5";
const NO_SORT = { key: "", direction: "asc" } as const;

type Props = {
  /** The list's settings, as a page declares them. */
  settings: RecordListProps;
  pick?: RowPick;
  /** Saves a row's `checkField`; its checkbox only shows the value without it. */
  onCheck?: (id: string, checked: boolean) => void;
  /** Saves a cell the viewer changes in place; the cells are read-only without it. */
  cellEdit?: CellEdit;
  selection?: RowSelection;
  slots?: { actions?: ReactNode; bulkActions?: ReactNode; menu?: ReactNode };
  /** Cells drawn by the list's own screen, by field or own column; one that draws nothing shows the field's value. */
  cells?: RowCells;
  ownColumns?: readonly OwnColumn[];
  /** Hears the ids of the rows on screen, each time they change. */
  onRowsShown?: (ids: string[]) => void;
};

/**
 * A table of a record type's records as the viewer may read them, filtered and ordered on the
 * server; on a narrow screen, rows. A viewer without any read grant on the type sees that the list
 * is not theirs to see. With `fold`, the list starts folded under its title and row count, and
 * shows nothing when it has no rows. With a `cellEdit`, the viewer changes a row's choice, person,
 * date and checkbox cells in place, each field they may change; narrow-screen rows stay read-only.
 */
export function RecordListView({
  settings,
  pick,
  onCheck,
  cellEdit,
  selection,
  slots,
  cells,
  ownColumns,
  onRowsShown,
}: Props) {
  const { recordType, fold, checkField, empty, importButton } = settings;
  const [open, setOpen] = useState(false);
  const listState = useRecordList(
    settings,
    Boolean(onCheck) || Boolean(cellEdit) || Boolean(settings.bulkSetFields),
    ownColumns,
  );
  const { types, type, query, changeSearch, viewer, resetPending, personal } = listState;
  const { listRead, connection, groupCount, more, total, tableGroups, rows, matching, loadMore } =
    shownRowsOf(listState, recordType);
  const { refresh: refreshPage } = useContext(PageCall);
  const listId = useRecordListId(recordType);
  const widths = widthsOfListView(listId, personal.enabled, query.view);
  const { columns, sort, hasToolbar } = query;
  const main = hasToolbar || query.views.length > 0;
  const filterBar = Boolean(type) && hasFilterBar(settings);
  const refused = types.data && !type;
  const ownControls = main || filterBar || personal.canRestore;
  const filtered = Boolean(query.search) || viewer.chipFilters.length > 0;
  // The first list of a tab counts it; it reports after each load.
  const loaded = query.group ? groupCount : connection?.edges.length;
  useTabRowCount(loaded, more, viewerNarrowedList(query, viewer), total, resetPending);
  const imports = useImportSheet(type);
  const pageActions = actionsWithImport(slots?.actions, importButton ? imports.open : undefined);
  const exports = useRecordListExports(recordType, type, listState);
  const fields = columns.flatMap((name) => query.allowedFields.find((f) => f.name === name) ?? []);
  useRowsShown(rows, onRowsShown);
  const labels = useLinkedLabels(fields, rows);
  const failed = Boolean(personal.viewsFailed) || hasFailed(types) || hasFailed(listRead);
  const check = rowCheckOf(
    checkField,
    type?.fields.find(({ name }) => name === checkField)?.label ?? "",
    onCheck,
  );

  const tableColumns = recordListColumns({
    fields,
    main,
    pick,
    check,
    cellEdit,
    cells,
    titleField: type?.titleField,
    highlight: query.search,
    recordType,
    labels,
  });
  const shownRows = refused || failed ? [] : rows;
  const notice = listNotice({
    refused,
    failed,
    // One lost connection fails several reads at once, so one click retries each of them.
    retry: () => {
      if (types.error) void types.refetch();
      if (personal.viewsFailed) personal.refetchViews();
      if (listRead.error) void listRead.refetch();
    },
  });
  const besideViews = !useIsDesktop() && query.views.length > 0;
  const count = !notice && !resetPending && type && loaded !== undefined && (
    <ListCount {...type} loaded={loaded} more={more} total={total} compact={besideViews} />
  );
  const bulk = useRecordListBulk(
    selection,
    Boolean(notice) || !listRead.data || listRead.loading,
    matching,
  );
  const selecting = bulk && bulk.selectedIds.size > 0;
  const actions = recordListSearchActions(query, { changeSearch: personal.showSearch });
  // A list with no rows on its first page says so in one line, without headers or an illustration.
  const noRows = hasNoRows(notice, listRead.data, tableGroups, rows);
  // A filter that matches nothing keeps the table, so the toolbar and the chip being typed stay put.
  const emptyLine = noRows && !filtered;
  const showControls = ownControls || plainListMenuShows(type, refused, emptyLine);
  const foldedEmpty = Boolean(fold && !notice && (tableGroups ? groupCount === 0 : !rows?.length));
  const showEmptyFold = foldedEmpty && (query.views.length > 0 || filtered || viewer.canFilter);
  const showResults = !fold || (foldedEmpty ? showEmptyFold && noRows : open);
  const viewEmpty = viewEmptyTextOf(personal.openTab?.declared, query, viewer.chipFields);
  const emptyList = (
    <EmptyRecordList
      title={viewEmpty ?? empty ?? t("processes.list.empty")}
      actions={!selecting && !fold && pageActions}
    />
  );
  // The toolbar sits in the rows' card, and on a wide screen the bulk bar does too.
  // A folded list hides its rows while they reload, so its toolbar stays above them and keeps focus.
  const inCard = Boolean(!fold && showResults && !emptyLine);
  const shownList = reopeningList(listState, foldedEmpty ? () => setOpen(true) : undefined);
  const listActions = !fold && !emptyLine && pageActions;
  const toolbar =
    !selecting && showControls
      ? recordListToolbar({
          list: shownList,
          columns: tableColumns,
          filterBar,
          count: !besideViews && count,
          searchHint: searchHintOf(type?.fields ?? [], type?.titleField),
          searchPlaceholder: filterBar ? searchPlaceholderOf(type) : undefined,
          ...exports.toolbar,
          exportFields: exportFieldsOf(fields, ownColumns, query.group?.name),
          onImport: importButton ? undefined : imports.open,
          menuItems: slots?.menu,
          // A list whose only control is the "…" menu keeps its buttons beside it.
          actions: !ownControls && listActions,
        })
      : undefined;
  const bulkBar = selecting && (
    <RecordListBulkBar
      bulk={bulk}
      setFields={bulkSetOf(settings, type)}
      // The whole page reads again, so its other lists show the change too.
      onChanged={() => void (refreshPage ? refreshPage() : listRead.refetch())}
      actions={slots?.bulkActions}
    />
  );
  const rowsNotice = recordListSearchNoticeOf(notice, noRows, listState, actions, viewEmpty);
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
      cells={cells}
      check={check}
      pick={pick}
      bulk={bulk}
      bulkBar={bulkBar}
      inCard={inCard}
      toolbar={toolbar}
      sort={sort ?? NO_SORT}
      onSortChange={(next) => changeSearch({ sort: nextSortOf(sort, next) })}
      notice={rowsNotice}
      scrollKey={listState.queryKey}
      more={loadMore}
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
            notice ? fold.title : foldTitleOf(fold.title, groupCount ?? rows?.length ?? 0, more)
          }
          open={open}
          toggle={() => setOpen(!open)}
          actions={!selecting && pageActions}
        />
      )}
      {showsControls && (
        <RecordListViewsRow
          count={besideViews && count}
          personal={shownList.personal}
          hasViews={query.views.length > 0}
          actions={(ownControls || !showControls) && listActions}
        />
      )}
      {bulkBar && <div className={cn(BULK_BAR_BOX, inCard && "md:hidden")}>{bulkBar}</div>}
      {toolbar && showsToolbar && !inCard && <TableToolbar {...toolbar} />}
      {showResults && (emptyLine ? emptyList : list)}
      {imports.sheet}
      {exports.panel}
    </div>
  );
}

/** Whether a read failed with nothing kept from before to show. */
function hasFailed({ data, error }: { data?: unknown; error?: unknown }): boolean {
  return Boolean(error) && !data;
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

function widthsOfListView(listId: string, personal: boolean, view: string | null) {
  return personal && view
    ? { columnWidthsId: listViewWidthsId(listId, view), columnWidthsFallbackId: listId }
    : { columnWidthsId: listId, columnWidthsFallbackId: undefined };
}

/** The list's own actions, with a button for the import beside them when `openImport` is given. */
function actionsWithImport(actions: ReactNode, openImport: (() => void) | undefined) {
  if (!openImport) return actions;
  return (
    <>
      {actions}
      <Button size="lg" className="w-fit sm:px-4" onClick={openImport}>
        <UploadSimple aria-hidden />
        {t("records.import.button")}
      </Button>
    </>
  );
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

function hasNoRows(
  notice: ReactNode,
  data: unknown,
  tableGroups: readonly unknown[] | undefined,
  rows: readonly unknown[] | undefined,
): boolean {
  return !notice && data !== undefined && (tableGroups ? tableGroups.length === 0 : !rows?.length);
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
