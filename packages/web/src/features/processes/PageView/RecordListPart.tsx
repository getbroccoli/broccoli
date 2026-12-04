import { useQuery } from "@apollo/client/react";
import { ListDashes, LockSimple, WarningCircle } from "@phosphor-icons/react";
import { type ComponentRenderProps, useBoundProp } from "@json-render/react";
import { portFilterOf, type RecordListProps } from "@broccoli/web-sdk/pages";
import { Button, DataTable, type DataTableColumn, TableState } from "@broccoli/web-sdk/ui";
import { type ReactNode, useState } from "react";

import { RecordListRowsDocument, RecordListTypeDocument } from "@/__generated__/graphql";
import { t } from "@/i18n";

import { FieldValue, type ListField } from "./FieldValue";
import { useLinkedLabels } from "./useLinkedLabels";

type Row = { id: string; title: string; values: Record<string, unknown> };

// The list keeps the record port's order: by title, then id.
const NO_SORT = { key: "title", direction: "asc" } as const;

/**
 * A table of a record type's records as the viewer may read them, filtered on the server; a viewer
 * without any read grant on the type sees that the list is not theirs to see. With a `selection`
 * or a `select` event, a row pick writes the row's id to the selection, then gives `select`.
 */
export function RecordListPart({ element, bindings, on }: ComponentRenderProps<RecordListProps>) {
  const { recordType, columns, filter = [] } = element.props;
  const [, select] = useBoundProp<string>(undefined, bindings?.selection);
  const selectEvent = on("select");
  const pick =
    bindings?.selection || selectEvent.bound
      ? ({ id }: Row) => {
          select(id);
          selectEvent.emit();
        }
      : undefined;
  const [after, setAfter] = useState<string | null>(null);
  const types = useQuery(RecordListTypeDocument, { fetchPolicy: "cache-first" });
  const type = types.data?.recordTypes.find((each) => each.recordType === recordType);
  const records = useQuery(RecordListRowsDocument, {
    variables: { recordType, filter: filter.map(portFilterOf), fields: columns, after },
    skip: !type,
    // Rows hold only the fields asked for: kept out of the cache, two lists of one record type
    // showing different fields never overwrite each other's values.
    fetchPolicy: "no-cache",
  });
  const connection = records.data?.records;
  const rows: Row[] | undefined = connection?.edges.map(({ node }) => ({
    id: node.id,
    title: node.title,
    values: node.valuesJson as Record<string, unknown>,
  }));
  const fields = columns.flatMap((name) => type?.fields.find((field) => field.name === name) ?? []);
  const labels = useLinkedLabels(fields, rows);
  const refused = types.data && !type;
  const failed = (types.error && !types.data) || (records.error && !records.data);

  const tableColumns: DataTableColumn<Row>[] = fields.map((field: ListField, index) => ({
    id: field.name,
    header: field.label,
    cell: (row) => {
      const value = <FieldValue field={field} value={row.values[field.name]} labels={labels} />;
      // Keyboard users pick a row through its first cell; a click anywhere in the row picks it too.
      return index === 0 && pick ? <PickButton row={row} pick={pick} value={value} /> : value;
    },
  }));
  return (
    <DataTable
      columns={tableColumns}
      rows={refused || failed ? [] : rows}
      getRowId={({ id }) => id}
      onRowClick={pick}
      sort={NO_SORT}
      onSortChange={() => {}}
      isLoading={records.loading && Boolean(records.data)}
      emptyState={
        <TableState
          icon={ListDashes}
          title={t("processes.list.empty", { records: type?.labelPlural.toLowerCase() ?? "" })}
        />
      }
      notice={listNotice({
        refused,
        failed,
        // The rows wait on the record type, so a failed type read is the one to try again.
        retry: () => void (types.error ? types.refetch() : records.refetch()),
      })}
      pager={
        connection && {
          hasNextPage: connection.pageInfo.hasNextPage,
          isFirstPage: after === null,
          onNext: connection.pageInfo.endCursor
            ? () => setAfter(connection.pageInfo.endCursor ?? null)
            : undefined,
          onFirst: () => setAfter(null),
        }
      }
    />
  );
}

/** The first cell of a row people pick: a button named by the record's title, showing the cell's value. */
function PickButton({
  row,
  pick,
  value,
}: {
  row: Row;
  pick: (row: Row) => void;
  value: ReactNode;
}) {
  return (
    <button
      type="button"
      onClick={() => pick(row)}
      className="-mx-1 flex min-h-6 w-full min-w-0 items-center rounded-md px-1 text-left outline-none hover:underline focus-visible:ring-3 focus-visible:ring-ring/50"
    >
      <span className="sr-only">{t("processes.list.pick", { title: row.title })}</span>
      {value}
    </button>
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
