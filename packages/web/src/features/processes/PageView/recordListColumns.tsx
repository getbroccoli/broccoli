import type { ComponentRenderProps } from "@json-render/react";
import type { RecordListProps } from "@getbroccoli/web-sdk/pages";
import type { DataTableColumn } from "@getbroccoli/web-sdk/ui";
import type { ReactNode } from "react";

import { EditableCell } from "./EditableCell";
import { FieldValue } from "./FieldValue";
import { CELL_EDIT_KINDS, type ListField } from "./listField";
import { PickButton } from "./PickButton";
import type { ListRow } from "./RecordListRows";
import type { LinkedLabels } from "./useLinkedLabels";

type RenderProps = ComponentRenderProps<RecordListProps>;

/** Columns for a record list, including any in-place editors and its separate check field. */
export function recordListColumns({
  fields,
  main,
  pick,
  check,
  changeEvent,
  titleField,
  element,
  labels,
}: {
  fields: ListField[];
  main: boolean;
  pick?: (row: ListRow) => void;
  check?: (row: ListRow) => ReactNode;
  changeEvent: ReturnType<RenderProps["on"]>;
  titleField?: string | null;
  element: RenderProps["element"];
  labels: LinkedLabels;
}): DataTableColumn<ListRow>[] {
  const fieldColumns: DataTableColumn<ListRow>[] = fields.map((field: ListField, index) => ({
    id: field.name,
    header: field.label,
    sortKey: main && field.sortable ? field.name : undefined,
    cell: (row) => {
      // The first cell of a list that picks rows stays the keyboard's way to pick one.
      const editable =
        !(index === 0 && pick) &&
        changeEvent.bound &&
        CELL_EDIT_KINDS.has(field.kind) &&
        field.name !== titleField &&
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
  return check
    ? [{ id: "$check", header: "", className: "w-10", cell: check }, ...fieldColumns]
    : fieldColumns;
}
