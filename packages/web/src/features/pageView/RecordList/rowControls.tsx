import { useBoundProp } from "@json-render/react";

import { t } from "@/i18n";

import type { ListRow } from "./RecordListRows";
import { RowCheck } from "./RowCheck";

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
  selection: string | undefined,
  selectionField: string | undefined,
  selectEvent: { bound: boolean; emit: () => void },
) {
  const [, select] = useBoundProp<string>(undefined, selection);
  if (!selection && !selectEvent.bound) return undefined;
  return ({ id, values }: ListRow) => {
    select(selectionField ? textOf(values[selectionField]) : id);
    selectEvent.emit();
  };
}

/** A field's value as a selection's text; empty when it is no text or number, so nothing opens. */
function textOf(value: unknown): string {
  return typeof value === "string" || typeof value === "number" ? String(value) : "";
}
