import {
  DataTable,
  type DataTableColumn,
  type DataTableGroup,
  type TableMoreProps,
  type DataTableSort,
  TableToolbar,
} from "@getbroccoli/web-sdk/ui";
import type { ReactNode } from "react";

import { RecordListPageCheck } from "./RecordListBulkBar";
import { RecordListRows, type ListRow } from "./RecordListRows";
import type { ListField } from "../listField";
import type { ListSearch } from "./listQueryOf";
import type { RowCells } from "./ownCells";
import type { recordListToolbar } from "./recordListToolbar";
import type { RowPick } from "./rowControls";
import type { LinkedLabels } from "../useLinkedLabels";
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
  scrollKey: string;
  hasToolbar: boolean;
  changeSearch: (patch: ListSearch) => void;
  shownRows: ListRow[] | undefined;
  groups: DataTableGroup<ListRow>[] | undefined;
  fields: ListField[];
  labels: LinkedLabels;
  cells: RowCells | undefined;
  check: ((row: ListRow) => ReactNode) | undefined;
  pick: RowPick | undefined;
  bulk: Bulk | undefined;
  bulkBar: ReactNode;
  inCard: boolean;
  toolbar: Toolbar | undefined;
  sort: DataTableSort;
  onSortChange: (next: DataTableSort) => void;
  notice: ReactNode;
  more: TableMoreProps | undefined;
};

/** The list's wide-screen table and narrow-screen rows, sharing the same rows and toolbar. */
export function RecordListData({
  tableColumns,
  titleField,
  highlight,
  widths,
  browserRevision,
  scrollKey,
  hasToolbar,
  changeSearch,
  shownRows,
  groups,
  fields,
  labels,
  cells,
  check,
  pick,
  bulk,
  bulkBar,
  inCard,
  toolbar,
  sort,
  onSortChange,
  notice,
  more,
}: Props) {
  return (
    <>
      <div className="hidden md:block">
        <DataTable
          key={browserRevision}
          scrollKey={scrollKey}
          columns={tableColumns}
          columnWidthsId={widths.columnWidthsId}
          columnWidthsFallbackId={widths.columnWidthsFallbackId}
          onColumnsReorder={hasToolbar ? (order) => changeSearch({ columns: order }) : undefined}
          rows={shownRows}
          groups={groups}
          getRowId={({ id }) => id}
          onRowClick={pick?.open}
          selection={bulk}
          bulkBar={inCard && bulkBar}
          toolbar={inCard && toolbar?.start}
          toolbarEnd={inCard && toolbar?.end}
          menu={inCard && toolbar?.menu}
          sort={sort}
          onSortChange={onSortChange}
          // The empty line shows in place of the table, so the table has none of its own.
          emptyState={null}
          notice={notice}
          more={more}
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
        cells={cells}
        check={bulk?.check ?? check}
        pageCheck={
          bulk && shownRows?.length ? <RecordListPageCheck bulk={bulk} rows={shownRows} /> : null
        }
        pick={pick}
        notice={notice}
        more={more}
      />
    </>
  );
}
