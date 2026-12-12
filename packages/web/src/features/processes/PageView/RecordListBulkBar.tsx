import { BulkBar, Checkbox, Label } from "@getbroccoli/web-sdk/ui";
import type { ReactNode } from "react";

import { t } from "@/i18n";

import { BulkActionsDisabled, ClearBulkSelection } from "./bulkAction";
import type { ListRow } from "./RecordListRows";
import type { useRecordListBulk } from "./useRecordListBulk";

/** The page checkbox for the narrow layout, where the table header is hidden. */
export function RecordListPageCheck({
  bulk,
  rows,
}: {
  bulk: NonNullable<ReturnType<typeof useRecordListBulk>>;
  rows: ListRow[];
}) {
  const ids = rows.map(({ id }) => id);
  const checked = ids.every((id) => bulk.selectedIds.has(id));
  return (
    <Label className="min-h-11 gap-3 border-b border-border/60 px-3">
      <Checkbox
        checked={checked}
        indeterminate={!checked && ids.some((id) => bulk.selectedIds.has(id))}
        disabled={bulk.disabled}
        onCheckedChange={(next) => bulk.toggle(ids, next)}
      />
      {t("processes.list.selectPage")}
    </Label>
  );
}

/** Puts the list's actions and their success callback in the shared bulk action bar. */
export function RecordListBulkBar({
  bulk,
  actions,
}: {
  bulk: NonNullable<ReturnType<typeof useRecordListBulk>>;
  actions: ReactNode;
}) {
  return (
    <ClearBulkSelection value={bulk.clear}>
      <div className="flex min-h-[53px] flex-wrap items-center gap-3 rounded-xl bg-row-selected px-3 py-2.5">
        <BulkBar
          count={bulk.selectedIds.size}
          actions={<BulkActionsDisabled value={bulk.disabled}>{actions}</BulkActionsDisabled>}
          onClear={bulk.clear}
        />
      </div>
    </ClearBulkSelection>
  );
}
