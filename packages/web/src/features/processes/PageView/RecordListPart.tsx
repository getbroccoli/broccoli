import { useQuery } from "@apollo/client/react";
import { CaretRight, LockSimple, Tray, WarningCircle } from "@phosphor-icons/react";
import { type ComponentRenderProps, useBoundProp } from "@json-render/react";
import { useNavigate, useSearch } from "@tanstack/react-router";
import { portFilterOf, type RecordListProps } from "@getbroccoli/web-sdk/pages";
import {
  Button,
  cn,
  DataTable,
  type DataTableColumn,
  type DataTableSort,
  TableState,
} from "@getbroccoli/web-sdk/ui";
import { type ReactNode, use, useEffect, useRef, useState } from "react";

import { RecordListRowsDocument, RecordListTypeDocument } from "@/__generated__/graphql";
import { t } from "@/i18n";

import { FieldValue } from "./FieldValue";
import { foldTitleOf } from "./foldTitleOf";
import type { ListField } from "./listField";
import { listQueryOf, type ListSearch } from "./listQueryOf";
import { PickButton } from "./PickButton";
import { type ListRow, RecordListRows } from "./RecordListRows";
import { RecordListToolbar } from "./RecordListToolbar";
import { RowCheck } from "./RowCheck";
import { TabRows } from "./tabRows";
import { useLinkedLabels } from "./useLinkedLabels";

type Row = ListRow;

const NO_SORT = { key: "", direction: "asc" } as const;

/**
 * A table of a record type's records as the viewer may read them, filtered and ordered on the
 * server; on a narrow screen, rows. A viewer without any read grant on the type sees that the list
 * is not theirs to see. With a `selection` or a `select` event, a row pick writes the row's id, or
 * its `selectionField` value, to the selection, then gives `select`. With `fold`, the list starts
 * folded under its title and row count, and shows nothing when it has no rows.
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
  const pick =
    bindings?.selection || selectEvent.bound
      ? ({ id, values }: Row) => {
          select(selectionField ? textOf(values[selectionField]) : id);
          selectEvent.emit();
        }
      : undefined;
  const [open, setOpen] = useState(false);
  const { types, type, query, after, setAfter, changeSearch, records } = useRecordList(
    element.props,
    Boolean(bindings?.checkState),
  );
  const { columns, sort } = query;
  const main = query.hasToolbar || query.views.length > 0;
  const filtered = query.viewerFilter.length > 0;
  const connection = records.data?.records;
  // The first list of a tab counts it; it reports after each load.
  const tab = use(TabRows);
  const self = useRef({});
  useEffect(() => tab?.claim(self.current), [tab]);
  const loaded = connection?.edges.length;
  const more = connection?.pageInfo.hasNextPage ?? false;
  useEffect(() => {
    if (loaded !== undefined && after === null && (!main || (!filtered && loaded > 0))) {
      tab?.report(self.current, { rows: loaded, more });
    }
  }, [tab, loaded, more, after, filtered, main]);
  const rows: Row[] | undefined = connection?.edges.map(({ node }) => ({
    id: node.id,
    title: node.title,
    values: node.valuesJson as Record<string, unknown>,
    canUpdate: node.access?.canUpdate,
  }));
  const fields = columns.flatMap((name) => type?.fields.find((field) => field.name === name) ?? []);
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

  const fieldColumns: DataTableColumn<Row>[] = fields.map((field: ListField, index) => ({
    id: field.name,
    header: field.label,
    sortKey: main && field.sortable ? field.name : undefined,
    cell: (row) => {
      const value = <FieldValue field={field} value={row.values[field.name]} labels={labels} />;
      // Keyboard users pick a row through its first cell; a click anywhere in the row picks it too.
      if (index > 0 || !pick) return value;
      return (
        <PickButton title={row.title} onPick={() => pick(row)}>
          {value}
        </PickButton>
      );
    },
  }));
  const tableColumns = check
    ? [{ id: CHECK_COLUMN, header: "", className: "w-10", cell: check }, ...fieldColumns]
    : fieldColumns;
  const shownRows = refused || failed ? [] : rows;
  const notice = listNotice({
    refused,
    failed,
    // The rows wait on the record type, so a failed type read is the one to try again.
    retry: () => void (types.error ? types.refetch() : records.refetch()),
  });
  const isLoading = records.loading && Boolean(records.data);
  // A list with no rows on its first page says so in one line, without headers or an illustration.
  const noRows = !notice && after === null && records.data !== undefined && !rows?.length;
  const pager = connection && {
    hasNextPage: connection.pageInfo.hasNextPage,
    isFirstPage: after === null,
    onNext: connection.pageInfo.endCursor
      ? () => setAfter(connection.pageInfo.endCursor ?? null)
      : undefined,
    onFirst: () => setAfter(null),
  };
  const toolbar = (actions = false) =>
    (main || (actions && slots?.actions)) && (
      <RecordListToolbar
        query={query}
        changeSearch={changeSearch}
        hasOptionalColumns={Boolean(element.props.optionalColumns?.length)}
        actions={actions && slots?.actions}
      />
    );
  const emptyList = (
    <div className="grid gap-2">
      {toolbar()}
      <div className="rounded-xl border border-border bg-card">
        <TableState
          icon={Tray}
          title={filtered ? t("processes.list.noMatches") : (empty ?? t("processes.list.empty"))}
          action={
            !fold &&
            slots?.actions && (
              <div className="flex flex-wrap justify-center gap-2 empty:hidden">
                {slots.actions}
              </div>
            )
          }
        />
      </div>
    </div>
  );
  const list = (
    <>
      <div className="empty:hidden md:hidden">{toolbar(!fold)}</div>
      <div className="hidden md:block">
        <DataTable
          columns={tableColumns}
          rows={shownRows}
          getRowId={({ id }) => id}
          onRowClick={pick}
          sort={sort ?? NO_SORT}
          onSortChange={(next) => changeSearch({ sort: nextSortOf(sort, next) })}
          toolbar={toolbar(!fold)}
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
        check={check}
        pick={pick}
        notice={notice}
        isLoading={isLoading}
        pager={pager}
      />
    </>
  );
  if (!fold) return noRows ? emptyList : <div className="grid gap-2">{list}</div>;
  if (!notice && !rows?.length && after === null) {
    return noRows && (query.views.length > 0 || filtered) ? emptyList : null;
  }
  // Past the first page, the rows no longer count the list.
  const title =
    notice || after !== null ? fold.title : foldTitleOf(fold.title, rows?.length ?? 0, more);
  return (
    <div className="grid gap-2">
      <FoldHeading
        title={title}
        open={open}
        toggle={() => setOpen(!open)}
        actions={slots?.actions}
      />
      {open && (noRows ? emptyList : list)}
    </div>
  );
}

function FoldHeading({
  title,
  open,
  toggle,
  actions,
}: {
  title: string;
  open: boolean;
  toggle: () => void;
  actions?: ReactNode;
}) {
  return (
    <div className="flex flex-wrap items-center justify-between gap-2">
      <Button
        variant="ghost"
        aria-expanded={open}
        onClick={toggle}
        className="h-auto min-h-11 w-full justify-start text-left whitespace-normal md:min-h-8 md:w-fit"
      >
        <CaretRight className={cn("transition-transform", open && "rotate-90")} aria-hidden />
        {title}
      </Button>
      {actions && <div className="flex flex-wrap justify-end gap-2 empty:hidden">{actions}</div>}
    </div>
  );
}

function useRecordList(props: RecordListProps, withAccess: boolean) {
  const { recordType, selectionField, checkField } = props;
  const types = useQuery(RecordListTypeDocument, { fetchPolicy: "cache-first" });
  const type = types.data?.recordTypes.find((each) => each.recordType === recordType);
  const search = useSearch({ strict: false });
  const navigate = useNavigate();
  const query = listQueryOf(search, props, type?.fields ?? []);
  const { columns, filter, order } = query;
  const queryKey = JSON.stringify([recordType, query.view, columns, filter, order]);
  const [position, setPosition] = useState({ queryKey, after: null as string | null });
  const after = position.queryKey === queryKey ? position.after : null;
  const setAfter = (next: string | null) => setPosition({ queryKey, after: next });
  if (position.queryKey !== queryKey) setAfter(null);
  const changeSearch = (patch: ListSearch) =>
    void navigate({
      to: ".",
      search: (previous: Record<string, unknown>) => ({ ...previous, ...patch }),
      replace: true,
    });
  const records = useQuery(RecordListRowsDocument, {
    variables: {
      recordType,
      filter: filter.map(portFilterOf),
      fields: [
        ...new Set([...columns, ...[selectionField, checkField].flatMap((name) => name ?? [])]),
      ],
      order,
      after,
      withAccess,
    },
    skip: !type,
    // Rows hold only the fields asked for: kept out of the cache, two lists of one record type
    // showing different fields never overwrite each other's values.
    fetchPolicy: "no-cache",
  });
  return { types, type, query, after, setAfter, changeSearch, records };
}

const CHECK_COLUMN = "$check";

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
