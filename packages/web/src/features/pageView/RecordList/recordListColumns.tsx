import type { ComponentRenderProps } from "@json-render/react";
import { isFieldShown } from "@getbroccoli/sdk/customFields";
import type { RecordListProps } from "@getbroccoli/web-sdk/pages";
import { cn, type DataTableColumn } from "@getbroccoli/web-sdk/ui";
import type { ReactNode } from "react";

import { RecordLabelPicker } from "@/features/labels";

import { EditableCell } from "./EditableCell";
import { FieldValue } from "../FieldValue";
import { CELL_EDIT_KINDS, type ListField } from "../listField";
import { PickButton } from "./PickButton";
import type { ListRow } from "./RecordListRows";
import type { RowPick } from "./rowControls";
import { RowLink } from "./RowLink";
import type { LinkedLabels } from "../useLinkedLabels";

type RenderProps = ComponentRenderProps<RecordListProps>;

/** Columns for a record list, including any in-place editors and its separate check field. */
export function recordListColumns({
  fields,
  main,
  pick,
  check,
  changeEvent,
  titleField,
  highlight,
  element,
  labels,
}: {
  fields: ListField[];
  main: boolean;
  pick?: RowPick;
  check?: (row: ListRow) => ReactNode;
  changeEvent: ReturnType<RenderProps["on"]>;
  titleField?: string | null;
  highlight?: string;
  element: RenderProps["element"];
  labels: LinkedLabels;
}): DataTableColumn<ListRow>[] {
  const fieldColumns: DataTableColumn<ListRow>[] = fields.map((field: ListField, index) => ({
    id: field.name,
    header: field.label,
    sortKey: main && field.sortable ? field.name : undefined,
    cell: (row) => {
      // The first cell of a list that picks rows stays the keyboard's way to pick one.
      const pickable = !(index === 0 && pick);
      // A field its rule hides in this row keeps its column, with an empty cell.
      const shown = isFieldShown(field, row.values);
      if (pickable && !shown) return null;
      // Labels change through their own save, which checks the record's update right rather than a
      // field's, so a list whose cells save at all shows them as the button that opens their picker.
      if (field.kind === "LABELS" && pickable && changeEvent.bound && row.canUpdate) {
        return labelsCellOf(row, field, element.props.recordType);
      }
      const editable =
        pickable &&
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
      const value = shown ? fieldValueOf(field, row, labels, titleField, highlight) : null;
      if (!pick) return value;
      if (index > 0) return field.name === titleField ? titleLinkOf(value, row, pick) : value;
      // Keyboard users pick a row through its first cell; a click anywhere in the row picks it too.
      return (
        <PickButton row={row} pick={pick}>
          {value}
        </PickButton>
      );
    },
  }));
  return check
    ? [{ id: "$check", header: "", className: "w-10 pr-0", cell: check }, ...fieldColumns]
    : fieldColumns;
}

function labelsCellOf(row: ListRow, field: ListField, recordType: string) {
  const value = row.values[field.name];
  const labelIds = Array.isArray(value) ? value.map(String) : [];
  return (
    // An empty cell shows nothing until the row is hovered or the cell has the keyboard.
    <div
      className={cn(
        "min-w-32",
        labelIds.length === 0 &&
          "opacity-0 transition-opacity group-hover/row:opacity-100 focus-within:opacity-100",
      )}
    >
      <RecordLabelPicker record={{ recordType, recordId: row.id }} labelIds={labelIds} canChange />
    </div>
  );
}

/** A title after the first column, linking to the page the row's pick opens; plain when there is no page or no title. */
function titleLinkOf(title: ReactNode, row: ListRow, pick: RowPick) {
  const href = pick.addressOf(row);
  if (!href || !row.title) return title;
  return (
    <RowLink href={href} onPick={() => pick.open(row)} skipsTab className="hover:underline">
      {title}
    </RowLink>
  );
}

function fieldValueOf(
  field: ListField,
  row: ListRow,
  labels: LinkedLabels,
  titleField: string | null | undefined,
  highlight: string | undefined,
) {
  return (
    <FieldValue
      field={field}
      value={row.values[field.name]}
      labels={labels}
      highlight={highlight}
      titleField={titleField}
      colour={row.colour}
    />
  );
}
