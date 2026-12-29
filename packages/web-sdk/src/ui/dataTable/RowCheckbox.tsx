import { t } from "../../copy";
import { Checkbox } from "../checkbox";

import type { DataTableSelection } from "./DataTable";

type Props<Row> = {
  selection: DataTableSelection<Row>;
  row: Row;
  id: string;
  onToggle: (ids: string[], checked: boolean) => void;
};

/** A row's checkbox, or its empty place, which keeps a row nobody can pick in line. */
export function RowCheckbox<Row>({ selection, row, id, onToggle }: Props<Row>) {
  if (selection.canSelect && !selection.canSelect(row)) {
    return <span className="size-4 shrink-0" />;
  }
  return (
    <Checkbox
      aria-label={t("table.selectRow", { name: selection.rowLabel(row) })}
      checked={selection.selectedIds.has(id)}
      disabled={selection.disabled}
      onCheckedChange={(checked) => onToggle([id], checked)}
    />
  );
}
