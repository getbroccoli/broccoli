import { BulkBar, Checkbox, Label } from "@getbroccoli/web-sdk/ui";
import type { ComponentProps, ReactNode } from "react";

import { t } from "@/i18n";

import { BulkSetFields } from "./BulkSetFields";
import { BulkActionsDisabled, ClearBulkSelection } from "../bulkAction";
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
  const { canSelect } = bulk;
  const ids = (canSelect ? rows.filter(canSelect) : rows).map(({ id }) => id);
  if (ids.length === 0) return null;
  const checked = ids.every((id) => bulk.selectedIds.has(id));
  return (
    <Label className="min-h-11 gap-3 border-b border-border/60 px-3">
      {/* As wide as a row's touch target, so the checkboxes line up. */}
      <span className="flex min-w-11 justify-center">
        <Checkbox
          checked={checked}
          indeterminate={!checked && ids.some((id) => bulk.selectedIds.has(id))}
          disabled={bulk.disabled}
          onCheckedChange={(next) => bulk.toggle(ids, next)}
        />
      </span>
      {t("processes.list.selectPage")}
    </Label>
  );
}

/** The bulk bar's contents: the list's actions and their success callback; the caller gives it its box. */
export function RecordListBulkBar({
  bulk,
  setFields,
  onChanged,
  actions,
}: {
  bulk: NonNullable<ReturnType<typeof useRecordListBulk>>;
  /** The built-in "Set field" menus, which come before the module's own actions. */
  setFields?: Omit<ComponentProps<typeof BulkSetFields>, "selectedIds" | "onChanged" | "refresh">;
  /** Reads the list again after a "Set field" changed rows. */
  onChanged?: () => void;
  actions: ReactNode;
}) {
  return (
    <ClearBulkSelection value={bulk.clear}>
      <BulkBar
        count={bulk.selectedIds.size}
        actions={
          <BulkActionsDisabled value={bulk.disabled}>
            {setFields && setFields.fields.length > 0 && (
              <BulkSetFields
                {...setFields}
                selectedIds={bulk.selectedIds}
                refresh={() => onChanged?.()}
                onChanged={() => {
                  bulk.clear();
                  onChanged?.();
                }}
              />
            )}
            {actions}
          </BulkActionsDisabled>
        }
        onClear={bulk.clear}
        selectAll={bulk.selectAll}
      />
    </ClearBulkSelection>
  );
}
