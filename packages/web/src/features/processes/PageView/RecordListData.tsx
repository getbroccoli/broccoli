import {
  DataTable,
  type DataTableColumn,
  type DataTableGroup,
  type DataTablePager,
  type DataTableSort,
  TableToolbar,
} from "@getbroccoli/web-sdk/ui";
import type { ReactNode } from "react";

import { RecordListPageCheck } from "./RecordListBulkBar";
import { RecordListRows, type ListRow } from "./RecordListRows";
import type { ListField } from "./listField";
import type { ListSearch } from "./listQueryOf";
import type { recordListToolbar } from "./recordListToolbar";
import type { LinkedLabels } from "./useLinkedLabels";
import type { useRecordListBulk } from "./useRecordListBulk";

type Bulk = NonNullable<ReturnType<typeof useRecordListBulk>>;
type Toolbar = ReturnType<typeof recordListToolbar>;

type Props = {
  tableColumns: DataTableColumn<ListRow>[];
  /** The record type's title field, which narrow-screen rows highlight. */
  titleField?: string | null;
  /** The word search whose matches highlight in the title column. */
  highlight?: string;
  widths: { columnWidthsId: string; columnWidthsFallbackId?: string };
  browserRevision: number;
  hasToolbar: boolean;
  changeSearch: (patch: ListSearch) => void;
  shownRows: ListRow[] | undefined;
  groups: DataTableGroup<ListRow>[] | undefined;
  fields: ListField[];
  labels: LinkedLabels;
  check: ((row: ListRow) => ReactNode) | undefined;
  pick: ((row: ListRow) => void) | undefined;
  bulk: Bulk | undefined;
  bulkBar: ReactNode;
  inCard: boolean;
  toolbar: Toolbar | undefined;
  sort: DataTableSort;
  onSortChange: (next: DataTableSort) => void;
  isLoading: boolean;
  notice: ReactNode;
  pager: DataTablePager | undefined;
  summary: ReactNode;
};

/** The list's wide-screen table and narrow-screen rows, sharing their data and footer. */
export function RecordListData({
  tableColumns,
  titleField,
  highlight,
  widths,
  browserRevision,
  hasToolbar,
  changeSearch,
  shownRows,
  groups,
  fields,
  labels,
  check,
  pick,
  bulk,
  bulkBar,
  inCard,
  toolbar,
  sort,
  onSortChange,
  isLoading,
  notice,
  pager,
  summary,
}: Props) {
  return (
    <>
      <div className="hidden md:block">
        <DataTable
          key={browserRevision}
          columns={tableColumns}
          columnWidthsId={widths.columnWidthsId}
          columnWidthsFallbackId={widths.columnWidthsFallbackId}
          onColumnsReorder={hasToolbar ? (order) => changeSearch({ columns: order }) : undefined}
          rows={shownRows}
          groups={groups}
          getRowId={({ id }) => id}
          onRowClick={pick}
          selection={bulk}
          bulkBar={inCard && bulkBar}
          toolbar={inCard && toolbar?.start}
          toolbarEnd={inCard && toolbar?.end}
          menu={inCard && toolbar?.menu}
          sort={sort}
          onSortChange={onSortChange}
          isLoading={isLoading}
          // The empty line shows in place of the table, so the table has none of its own.
          emptyState={null}
          notice={notice}
          pager={pager}
          summary={summary}
        />
      </div>
      <RecordListRows
        className="md:hidden"
        toolbar={inCard && toolbar && <TableToolbar {...toolbar} />}
        rows={shownRows}
        groups={groups}
        fields={fields}
        titleField={titleField}
        highlight={highlight}
        labels={labels}
        check={bulk?.check ?? check}
        pageCheck={
          bulk && shownRows?.length ? <RecordListPageCheck bulk={bulk} rows={shownRows} /> : null
        }
        pick={pick}
        notice={notice}
        isLoading={isLoading}
        pager={pager}
        summary={summary}
      />
    </>
  );
}
