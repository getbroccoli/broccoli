import { useState, type KeyboardEvent } from "react";

import { t } from "@/i18n";

import { objectLabel } from "../objectLabel";
import type { RecordAction, Scope } from "../profileGrid";
import { type Column, type EditableProps, GridRow, type ReadOnlyProps, type Row } from "./GridRow";

const ROWS: readonly Row[] = [
  {
    scope: "self",
    label: "settings.permissions.row.self",
    description: "settings.permissions.rowDescription.self",
  },
  {
    scope: "all",
    label: "settings.permissions.row.everyone",
    description: "settings.permissions.rowDescription.everyone",
  },
  {
    scope: "direct_reports",
    label: "settings.permissions.row.directReports",
    description: "settings.permissions.rowDescription.directReports",
  },
  {
    scope: "all_reports",
    label: "settings.permissions.row.allReports",
    description: "settings.permissions.rowDescription.allReports",
  },
  {
    scope: "managers",
    label: "settings.permissions.row.managers",
    description: "settings.permissions.rowDescription.managers",
  },
];

/** The columns the first header row groups under CHANGE. */
const CHANGE_ACTIONS: readonly RecordAction[] = ["create", "update", "delete"];

const COLUMNS: readonly Column[] = [
  { action: "read", label: "settings.permissions.column.view" },
  { action: "create", label: "settings.permissions.column.add" },
  { action: "update", label: "settings.permissions.column.edit" },
  { action: "delete", label: "settings.permissions.column.delete" },
  { action: "act_as", label: "settings.permissions.column.actAs" },
];

type Props = EditableProps | ReadOnlyProps;

/** One object's grid: a row per who, a column per action it supports; a covered tick is grey and cannot change, a ticked row opens its field list, and in read-only mode a tick names its profiles. */
export function PermissionGrid(props: Props) {
  const { object } = props;
  const editable = "ticks" in props ? props : null;
  const readOnly = "readOnly" in props ? props.readOnly : null;
  const columns = COLUMNS.filter(({ action }) => object.actions.includes(action));
  const title = objectLabel(object.object);
  // One list at a time, so the grid, not the row, says which row's list is open.
  const [openScope, setOpenScope] = useState<Scope | null>(null);
  const closeOnEscape = (event: KeyboardEvent<HTMLTableElement>) => {
    if (event.key === "Escape") setOpenScope(null);
  };

  return (
    <div className="@container overflow-x-auto rounded-xl border border-border">
      <table
        className="w-full min-w-[32rem] text-sm"
        onKeyDown={editable ? closeOnEscape : undefined}
      >
        <thead className="text-left text-[11px] tracking-wide text-muted-foreground uppercase">
          {editable && <ChangeHeader columns={columns} />}
          <tr className="border-b border-border">
            <th scope="col" className="px-4 py-3 font-medium">
              {t("settings.permissions.column.who")}
            </th>
            {columns.map(({ action, label }) => (
              <th key={action} scope="col" className="w-20 px-3 py-3 text-center font-medium">
                {t(label)}
              </th>
            ))}
            {editable && (
              <th scope="col" className="w-40 px-3 py-3 text-left font-medium">
                {t("settings.permissions.column.fields")}
              </th>
            )}
          </tr>
        </thead>
        <tbody>
          {ROWS.map((row) => (
            <GridRow
              key={row.scope}
              object={object}
              title={title}
              columns={columns}
              row={row}
              editable={editable}
              readOnly={readOnly}
              open={openScope === row.scope}
              onToggleFieldList={() =>
                setOpenScope((current) => (current === row.scope ? null : row.scope))
              }
            />
          ))}
        </tbody>
      </table>
    </div>
  );
}

/** The editable grid's first header row: CHANGE over Add, Edit and Delete and underlined, as the boards show it; read-only grids keep one header row. */
function ChangeHeader({ columns }: { columns: readonly Column[] }) {
  const first = columns.findIndex(({ action }) => CHANGE_ACTIONS.includes(action));
  const last = columns.findLastIndex(({ action }) => CHANGE_ACTIONS.includes(action));
  if (first === -1) return null;
  return (
    <tr>
      <th scope="col" className="py-1" aria-hidden />
      {columns.slice(0, first).map(({ action }) => (
        <th key={action} scope="col" className="py-1" aria-hidden />
      ))}
      <th
        scope="col"
        colSpan={last - first + 1}
        className="border-b border-border px-3 py-1 text-center font-medium"
      >
        {t("settings.permissions.column.change")}
      </th>
      {columns.slice(last + 1).map(({ action }) => (
        <th key={action} scope="col" className="py-1" aria-hidden />
      ))}
      <th scope="col" className="py-1" aria-hidden />
    </tr>
  );
}
