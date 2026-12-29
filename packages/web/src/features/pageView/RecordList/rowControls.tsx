import { type ComponentRenderProps, useBoundProp, useStateStore } from "@json-render/react";
import type { PageActionBinding, RecordListProps } from "@getbroccoli/web-sdk/pages";

import { t } from "@/i18n";

import type { ListRow } from "./RecordListRows";
import { rowAddressOf } from "./rowAddressOf";
import { RowCheck } from "./RowCheck";

/** What picking a row does, and the address of the page it opens, null when it opens none. */
export type RowPick = {
  open: (row: ListRow) => void;
  addressOf: (row: ListRow) => string | null;
};

/** The read-only or editable checkbox of a list's `checkField` before each row, if it has one. */
export function useRowCheck(
  checkField: string | undefined,
  checkLabel: string,
  checkState: string | undefined,
  checkEvent: { emit: () => void },
) {
  const [, setCheck] = useBoundProp<{ id: string; value: boolean }>(undefined, checkState);
  if (checkField === undefined) return undefined;
  return (row: ListRow) => (
    <RowCheck
      checked={row.values[checkField] === true}
      label={t("processes.list.check", { field: checkLabel, title: row.title })}
      disabled={!checkState || !row.canUpdate}
      onChange={(value) => {
        setCheck({ id: row.id, value });
        checkEvent.emit();
      }}
    />
  );
}

/** Picks a row into the list's `selection`, or its `selectionField` value, then gives `select`. */
export function useRowPick(
  { props: { selectionField }, on }: ComponentRenderProps<RecordListProps>["element"],
  selection: string | undefined,
  selectEvent: { bound: boolean; emit: () => void },
): RowPick | undefined {
  const { state } = useStateStore();
  const [, select] = useBoundProp<string>(undefined, selection);
  if (!selection && !selectEvent.bound) return undefined;
  const pickedOf = ({ id, values }: ListRow) =>
    selectionField ? textOf(values[selectionField]) : id;
  return {
    open: (row) => {
      select(pickedOf(row));
      selectEvent.emit();
    },
    addressOf: (row) =>
      rowAddressOf(on?.select as PageActionBinding | undefined, state, {
        path: selection,
        value: pickedOf(row),
      }),
  };
}

/** A field's value as a selection's text; empty when it is no text or number, so nothing opens. */
function textOf(value: unknown): string {
  return typeof value === "string" || typeof value === "number" ? String(value) : "";
}
