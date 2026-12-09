import { Check } from "@phosphor-icons/react";
import type { ReactNode } from "react";
import { cn, Popover, PopoverContent, PopoverTrigger } from "@broccoli/web-sdk/ui";

import type { PermissionSettingsQuery } from "@/__generated__/graphql";
import { t, type MessageKey } from "@/i18n";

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

const ROWS: readonly { scope: Scope; label: MessageKey }[] = [
  { scope: "self", label: "settings.permissions.row.self" },
  { scope: "all", label: "settings.permissions.row.everyone" },
  { scope: "direct_reports", label: "settings.permissions.row.directReports" },
  { scope: "all_reports", label: "settings.permissions.row.allReports" },
  { scope: "managers", label: "settings.permissions.row.managers" },
];

const COLUMNS: readonly { action: RecordAction; label: MessageKey }[] = [
  { action: "read", label: "settings.permissions.column.view" },
  { action: "create", label: "settings.permissions.column.add" },
  { action: "update", label: "settings.permissions.column.edit" },
  { action: "delete", label: "settings.permissions.column.delete" },
  { action: "act_as", label: "settings.permissions.column.actAs" },
];

/** One read-only cell: whether a profile grants it, whether a wider row covers it, and the profiles it comes through. */
export type ReadOnlyCell = {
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
          <tr className="border-b border-border">
            <th scope="col" className="px-4 py-3 font-medium">
              {t("settings.permissions.column.who")}
            </th>
            {columns.map(({ action, label }) => (
              <th key={action} scope="col" className="w-20 px-3 py-3 text-center font-medium">
                {t(label)}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {ROWS.map(({ scope, label }) => (
            <GridRow
              key={scope}
              object={object}
              title={title}
              columns={columns}
              scope={scope}
              label={label}
              editable={editable}
              readOnly={readOnly}
            />
          ))}
        </tbody>
      </table>
    </div>
  );
}

/** One row: its name and field list while editing, or its summary line while read-only, then its cells. */
function GridRow({
  object,
  title,
  columns,
  scope,
  label,
  editable,
  readOnly,
}: {
  object: ObjectEntry;
  title: string;
  columns: readonly { action: RecordAction; label: MessageKey }[];
  scope: Scope;
  label: MessageKey;
  editable: EditableProps | null;
  readOnly: ReadOnlyProps["readOnly"] | null;
}) {
  const edited =
    editable?.codeTicks !== undefined && isRowEdited(editable.ticks, editable.codeTicks, scope);
  return (
    <tr className="border-b border-border last:border-0">
      <th scope="row" className="px-4 py-3 text-left font-semibold">
        <div className="flex flex-col items-start gap-1.5">
          <span>{t(label)}</span>
          {editable && edited && (
            <ResetToBuiltIn
              label={t("settings.permissions.resetRow", {
                object: title,
                row: t(label),
              })}
              disabled={editable.disabled}
              onReset={() => editable.onResetRow(scope)}
            />
          )}
          {editable
            ? object.fields.length > 0 &&
              rowOffersFields(editable.ticks, scope) && (
                <FieldsButton
                  object={object}
                  scope={scope}
                  rowLabel={t(label)}
                  ticks={editable.ticks}
                  disabled={editable.disabled}
                  onToggleEdit={editable.onToggleEdit}
                  onToggleSensitive={editable.onToggleSensitive}
                />
              )
            : readOnly?.rowSummary(scope)}
        </div>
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
