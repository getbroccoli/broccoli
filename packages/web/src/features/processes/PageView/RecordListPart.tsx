import { useQuery } from "@apollo/client/react";
import { LockSimple, Tray, WarningCircle } from "@phosphor-icons/react";
import { type ComponentRenderProps, useBoundProp } from "@json-render/react";
import { useNavigate, useSearch } from "@tanstack/react-router";
import { portFilterOf, type RecordListProps } from "@getbroccoli/web-sdk/pages";
import {
  Button,
  DataTable,
  type DataTableColumn,
  type DataTableSort,
  TableState,
} from "@getbroccoli/web-sdk/ui";
import { use, useEffect, useRef, useState } from "react";

import { RecordListRowsDocument, RecordListTypeDocument } from "@/__generated__/graphql";
import { t } from "@/i18n";

import { EditableCell } from "./EditableCell";
import { FieldValue } from "./FieldValue";
import { FoldHeading } from "./FoldHeading";
import { foldTitleOf } from "./foldTitleOf";
import { CELL_EDIT_KINDS, CREATED_BY, fieldsOf, type ListField } from "./listField";
import { listQueryOf, type ListSearch } from "./listQueryOf";
import { PickButton } from "./PickButton";
import { type ListRow, RecordListRows } from "./RecordListRows";
import { RecordListToolbar } from "./RecordListToolbar";
import { RowCheck } from "./RowCheck";
import { TabRows } from "./tabRows";
import { useLinkedLabels } from "./useLinkedLabels";
import { withCreatedBy } from "./usePageRecord";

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
  const { types, type, query, after, setAfter, changeSearch, records } = useRecordList(
    element.props,
    Boolean(bindings?.checkState) || changeEvent.bound,
  );
  const { columns, sort } = query;
  const main = query.hasToolbar || query.views.length > 0;
  const filtered = query.viewerFilter.length > 0;
  const connection = records.data?.records;
  // The first list of a tab counts it; it reports after each load.
  const tab = use(TabRows);
  const self = useRef({});
  useEffect(() => tab?.claim(self.current), [tab]);
  useEffect(() => (main ? tab?.keepVisible() : undefined), [tab, main]);
  const loaded = connection?.edges.length;
  const more = connection?.pageInfo.hasNextPage ?? false;
  useEffect(() => {
    if (loaded !== undefined && after === null) {
      tab?.report(self.current, { rows: loaded, more });
    }
  }, [tab, loaded, more, after]);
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

  const fieldColumns: DataTableColumn<Row>[] = fields.map((field: ListField, index) => ({
    id: field.name,
    header: field.label,
    sortKey: main && field.sortable ? field.name : undefined,
    cell: (row) => {
      // The first cell of a list that picks rows stays the keyboard's way to pick one.
      const editable =
        !(index === 0 && pick) &&
        changeEvent.bound &&
        CELL_EDIT_KINDS.has(field.kind) &&
        field.name !== type?.titleField &&
        row.editableFields?.includes(field.name);
      if (editable) {
        return (
          <EditableCell
            field={field}
            recordType={element.props.recordType}
            recordId={row.id}
            value={row.values[field.name]}
            labels={labels}
            on={element.on}
            emit={changeEvent.emit}
          />
        );
      }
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
  const foldedEmpty = fold && !notice && !rows?.length && after === null;
  const showEmptyFold = foldedEmpty && (query.views.length > 0 || filtered);
  const showResults = !fold || (foldedEmpty ? showEmptyFold && noRows : open);
  const emptyList = (
    <div className="rounded-xl border border-border bg-card">
      <TableState
        icon={Tray}
        title={filtered ? t("processes.list.noMatches") : (empty ?? t("processes.list.empty"))}
        action={
          !fold &&
          slots?.actions && (
            <div className="flex flex-wrap justify-center gap-2 empty:hidden">{slots.actions}</div>
          )
        }
      />
    </div>
  );
  const list = (
    <>
      <div className="hidden md:block">
        <DataTable
          columns={tableColumns}
          rows={shownRows}
          getRowId={({ id }) => id}
          onRowClick={pick}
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
        check={check}
        pick={pick}
        notice={notice}
        isLoading={isLoading}
        pager={pager}
      />
    </>
  );
  return (
    <div className="grid grid-cols-1 gap-2 empty:hidden">
      {fold && !foldedEmpty && (
        <FoldHeading
          title={
            notice || after !== null ? fold.title : foldTitleOf(fold.title, rows?.length ?? 0, more)
          }
          open={open}
          toggle={() => setOpen(!open)}
          actions={slots?.actions}
        />
      )}
      {(main || (!fold && !noRows && slots?.actions)) && (
        <div hidden={!showResults && !showEmptyFold}>
          <RecordListToolbar
            query={query}
            changeSearch={(patch) => {
              if (foldedEmpty) setOpen(true);
              changeSearch(patch);
            }}
            actions={!fold && !noRows && slots?.actions}
          />
        </div>
      )}
      {showResults && (noRows ? emptyList : list)}
    </div>
  );
}

function useRecordList(props: RecordListProps, withAccess: boolean) {
  const { recordType, selectionField, checkField } = props;
  const types = useQuery(RecordListTypeDocument, { fetchPolicy: "cache-first" });
  const type = types.data?.recordTypes.find((each) => each.recordType === recordType);
  const search = useSearch({ strict: false });
  const navigate = useNavigate();
  const query = listQueryOf(search, props, fieldsOf(type));
  const { columns, filter, order } = query;
  // Who created a row is read beside its values, not as one of them.
  const createdBy = columns.includes(CREATED_BY.name) && fieldsOf(type).includes(CREATED_BY);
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
      ].filter((name) => !(name === CREATED_BY.name && createdBy)),
      order,
      after,
      withAccess,
      withCreatedBy: createdBy,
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
