import { Check, X } from "@phosphor-icons/react";
import { useId, type ReactNode } from "react";
import { Button, cn, Popover, PopoverContent, PopoverTrigger } from "@broccoli/web-sdk/ui";

import type { PermissionSettingsQuery } from "@/__generated__/graphql";
import { t, type MessageKey } from "@/i18n";

import { AccessDot } from "../AccessDot";
import { fieldsLabel, selectableFields } from "../fieldsLabel";
import {
  isRowEdited,
  rowFieldsOf,
  rowOffersFields,
  type RecordAction,
  type Scope,
  type SensitiveColumn,
  type Ticks,
} from "../profileGrid";
import { ResetToBuiltIn } from "../ResetToBuiltIn";
import { FieldList } from "./FieldList";
import { FieldsButton } from "./FieldsButton";
import { PermissionCell } from "./PermissionCell";

type ObjectEntry = PermissionSettingsQuery["permissionProfiles"]["objects"][number];

/** One who-row: the scope it ticks, its name and the line under it that says whose records it reaches. */
export type Row = { scope: Scope; label: MessageKey; description: MessageKey };

/** One column: the action it ticks and its header. */
export type Column = { action: RecordAction; label: MessageKey };

/** One read-only cell: whether a profile grants it, whether a wider row covers it, and the profiles it comes through. */
export type ReadOnlyCell = {
  granted: boolean;
  covered: boolean;
  via: readonly string[];
};

export type EditableProps = {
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

export type ReadOnlyProps = {
  object: ObjectEntry;
  /** Each cell's profiles and a line under each row, instead of editing. */
  readOnly: {
    cell: (scope: Scope, action: RecordAction) => ReadOnlyCell | undefined;
    rowSummary: (scope: Scope) => ReactNode;
  };
};

type Props = {
  object: ObjectEntry;
  title: string;
  columns: readonly Column[];
  row: Row;
  editable: EditableProps | null;
  readOnly: ReadOnlyProps["readOnly"] | null;
  /** Whether this row's field list is the grid's one open list. */
  open: boolean;
  onToggleFieldList: () => void;
};

/** One row: its dot, name and description while editing, or its summary line while read-only, then its cells, and its field list under them while open. */
export function GridRow({
  object,
  title,
  columns,
  row,
  editable,
  readOnly,
  open,
  onToggleFieldList,
}: Props) {
  const { scope, label, description } = row;
  const listId = useId();
  const edited =
    editable?.codeTicks !== undefined && isRowEdited(editable.ticks, editable.codeTicks, scope);
  const summary =
    editable !== null && object.fields.length > 0 && rowOffersFields(editable.ticks, scope)
      ? fieldsLabel(
          rowFieldsOf(editable.ticks, scope),
          selectableFields(scope, object.fields),
          editable.ticks[scope],
        )
      : null;

  return (
    <>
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
            {summary !== null && (
              <div className="flex items-center gap-1">
                <FieldsButton
                  summary={summary}
                  label={t("settings.permissions.fields.open", {
                    object: title,
                    row: t(label),
                    summary,
                  })}
                  open={open}
                  listId={listId}
                  disabled={editable.disabled}
                  onToggle={onToggleFieldList}
                />
                {open && (
                  <Button
                    type="button"
                    size="icon-xs"
                    variant="ghost"
                    className="ml-auto"
                    aria-label={t("settings.permissions.fields.close", { row: t(label) })}
                    onClick={onToggleFieldList}
                  >
                    <X aria-hidden />
                  </Button>
                )}
              </div>
            )}
          </td>
        )}
      </tr>
      {editable && summary !== null && open && (
        <tr>
          <td colSpan={columns.length + 2} className="px-2 pb-2">
            <FieldList
              id={listId}
              object={object}
              scope={scope}
              rowLabel={t(label)}
              ticks={editable.ticks}
              disabled={editable.disabled}
              onToggleEdit={editable.onToggleEdit}
              onToggleSensitive={editable.onToggleSensitive}
            />
          </td>
        </tr>
      )}
    </>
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
