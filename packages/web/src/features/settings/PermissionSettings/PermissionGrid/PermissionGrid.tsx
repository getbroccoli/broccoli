import { Check } from "@phosphor-icons/react";
import type { ReactNode } from "react";
import { cn, Popover, PopoverContent, PopoverTrigger } from "@broccoli/web-sdk/ui";

import type { PermissionSettingsQuery } from "@/__generated__/graphql";
import { t, type MessageKey } from "@/i18n";

import { AccessDot } from "../AccessDot";
import { objectLabel } from "../objectLabel";
import {
  isRowEdited,
  rowOffersFields,
  type RecordAction,
  type Scope,
  type SensitiveColumn,
  type Ticks,
} from "../profileGrid";
import { ResetToBuiltIn } from "../ResetToBuiltIn";
import { FieldsButton } from "./FieldsButton";
import { PermissionCell } from "./PermissionCell";

type ObjectEntry = PermissionSettingsQuery["permissionProfiles"]["objects"][number];

/** One who-row: the scope it ticks, its name and the line under it that says whose records it reaches. */
type Row = { scope: Scope; label: MessageKey; description: MessageKey };

/** One column: the action it ticks and its header. */
type Column = { action: RecordAction; label: MessageKey };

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

/** One read-only cell: whether a profile grants it, whether a wider row covers it, and the profiles it comes through. */
type ReadOnlyCell = {
  granted: boolean;
  covered: boolean;
  via: readonly string[];
};

type EditableProps = {
  object: ObjectEntry;
  ticks: Ticks;
  /** Code's ticks when the profile is a built-in, so a row that differs shows Edited and Reset to built-in. */
  codeTicks?: Ticks;
  disabled: boolean;
  onResetRow: (scope: Scope) => void;
  onToggle: (scope: Scope, action: RecordAction, checked: boolean) => void;
  onToggleEdit: (scope: Scope, field: string, checked: boolean) => void;
  onToggleSensitive: (
    scope: Scope,
    column: SensitiveColumn,
    field: string,
    checked: boolean,
  ) => void;
};

type ReadOnlyProps = {
  object: ObjectEntry;
  /** Each cell's profiles and a line under each row, instead of editing. */
  readOnly: {
    cell: (scope: Scope, action: RecordAction) => ReadOnlyCell | undefined;
    rowSummary: (scope: Scope) => ReactNode;
  };
};

type Props = EditableProps | ReadOnlyProps;

/** One object's grid: a row per who, a column per action it supports; a covered tick is grey and cannot change, a ticked row opens its field list, and in read-only mode a tick names its profiles. */
export function PermissionGrid(props: Props) {
  const { object } = props;
  const editable = "ticks" in props ? props : null;
  const readOnly = "readOnly" in props ? props.readOnly : null;
  const columns = COLUMNS.filter(({ action }) => object.actions.includes(action));
  const title = objectLabel(object.object);

  return (
    <div className="overflow-x-auto rounded-xl border border-border">
      <table className="w-full min-w-[32rem] text-sm">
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

/** One row: its dot, name and description while editing, or its summary line while read-only, then its cells and its field list. */
function GridRow({
  object,
  title,
  columns,
  row,
  editable,
  readOnly,
}: {
  object: ObjectEntry;
  title: string;
  columns: readonly Column[];
  row: Row;
  editable: EditableProps | null;
  readOnly: ReadOnlyProps["readOnly"] | null;
}) {
  const { scope, label, description } = row;
  const edited =
    editable?.codeTicks !== undefined && isRowEdited(editable.ticks, editable.codeTicks, scope);
  return (
    <tr className="border-b border-border last:border-0">
      <th scope="row" className="px-4 py-3 text-left font-semibold">
        {editable ? (
          <div className="flex flex-col items-start gap-1.5">
            <span className="flex items-center gap-2">
              <AccessDot hasAccess={(editable.ticks[scope] ?? []).length > 0} />
              <span>{t(label)}</span>
            </span>
            <span className="text-xs font-normal text-muted-foreground">{t(description)}</span>
            {edited && (
              <ResetToBuiltIn
                label={t("settings.permissions.resetRow", {
                  object: title,
                  row: t(label),
                })}
                disabled={editable.disabled}
                onReset={() => editable.onResetRow(scope)}
              />
            )}
          </div>
        ) : (
          <div className="flex flex-col items-start gap-1.5">
            <span>{t(label)}</span>
            {readOnly?.rowSummary(scope)}
          </div>
        )}
      </th>
      {columns.map(({ action, label: columnLabel }) =>
        editable ? (
          <PermissionCell
            key={action}
            object={title}
            row={t(label)}
            scope={scope}
            action={action}
            column={t(columnLabel)}
            ticks={editable.ticks}
            disabled={editable.disabled}
            onToggle={editable.onToggle}
          />
        ) : (
          <td key={action} className="px-3 py-3 text-center">
            {readOnly && (
              <ReadOnlyTick
                cell={readOnly.cell(scope, action)}
                label={t("settings.permissions.cell", {
                  object: title,
                  row: t(label),
                  column: t(columnLabel),
                })}
              />
            )}
          </td>
        ),
      )}
      {editable && (
        <td className="px-3 py-3">
          {object.fields.length > 0 && rowOffersFields(editable.ticks, scope) && (
            <FieldsButton
              object={object}
              scope={scope}
              rowLabel={t(label)}
              ticks={editable.ticks}
              disabled={editable.disabled}
              onToggleEdit={editable.onToggleEdit}
              onToggleSensitive={editable.onToggleSensitive}
            />
          )}
        </td>
      )}
    </tr>
  );
}

/** A read-only tick with the profiles behind it: grey when a wider row covers it, and a tap or hover names them. */
function ReadOnlyTick({ cell, label }: { cell: ReadOnlyCell | undefined; label: string }) {
  if (!cell || (!cell.granted && !cell.covered)) return null;
  const via = t("settings.permissions.test.via", { profiles: cell.via.join(", ") });
  return (
    <Popover>
      <PopoverTrigger
        render={
          <button
            type="button"
            title={via}
            aria-label={`${label}, ${via}`}
            className="mx-auto grid size-6 place-items-center rounded outline-none hover:bg-muted focus-visible:ring-3 focus-visible:ring-ring/50"
          />
        }
      >
        <Check
          aria-hidden
          weight="bold"
          className={cn("size-4", cell.granted ? "text-foreground" : "text-muted-foreground/50")}
        />
      </PopoverTrigger>
      <PopoverContent className="w-auto px-2 py-1 text-xs">{via}</PopoverContent>
    </Popover>
  );
}
