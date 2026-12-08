import { Fragment } from "react";
import {
  Button,
  Checkbox,
  Popover,
  PopoverContent,
  PopoverHeader,
  PopoverTitle,
  PopoverTrigger,
} from "@broccoli/web-sdk/ui";

import type { PermissionSettingsQuery } from "@/__generated__/graphql";
import { t, type MessageKey } from "@/i18n";

import { fieldLabel, fieldsLabel } from "./fieldsLabel";
import { objectLabel } from "./objectLabel";
import {
  isAvailable,
  isCovered,
  rowFieldsOf,
  type RecordAction,
  type Scope,
  type SensitiveColumn,
  type Ticks,
} from "./profileGrid";

type ObjectEntry = PermissionSettingsQuery["permissionProfiles"]["objects"][number];
type FieldEntry = ObjectEntry["fields"][number];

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

type Props = {
  object: ObjectEntry;
  ticks: Ticks;
  disabled: boolean;
  onToggle: (scope: Scope, action: RecordAction, checked: boolean) => void;
  onToggleEdit: (scope: Scope, field: string, checked: boolean) => void;
  onToggleSensitive: (
    scope: Scope,
    column: SensitiveColumn,
    field: string,
    checked: boolean,
  ) => void;
};

/** One object's grid: a row per who, a column per action it supports; a covered tick is grey and cannot change, and a ticked row opens its field list. */
export function PermissionGrid({
  object,
  ticks,
  disabled,
  onToggle,
  onToggleEdit,
  onToggleSensitive,
}: Props) {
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
            <tr key={scope} className="border-b border-border last:border-0">
              <th scope="row" className="px-4 py-3 text-left font-semibold">
                <div className="flex flex-col items-start gap-1.5">
                  <span>{t(label)}</span>
                  {object.fields.length > 0 && (ticks[scope] ?? []).length > 0 && (
                    <FieldsButton
                      object={object}
                      scope={scope}
                      rowLabel={t(label)}
                      ticks={ticks}
                      disabled={disabled}
                      onToggleEdit={onToggleEdit}
                      onToggleSensitive={onToggleSensitive}
                    />
                  )}
                </div>
              </th>
              {columns.map(({ action, label: columnLabel }) => {
                const available = isAvailable(scope, action);
                const covered = isCovered(ticks, scope, action);
                const ticked = available && (ticks[scope] ?? []).includes(action);
                return (
                  <td key={action} className="px-3 py-3 text-center">
                    <Checkbox
                      checked={ticked}
                      disabled={disabled || covered || !available}
                      aria-label={t("settings.permissions.cell", {
                        object: title,
                        row: t(label),
                        column: t(columnLabel),
                      })}
                      onCheckedChange={(checked: boolean) => onToggle(scope, action, checked)}
                    />
                  </td>
                );
              })}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

type FieldsProps = {
  object: ObjectEntry;
  scope: Scope;
  rowLabel: string;
  ticks: Ticks;
  disabled: boolean;
  onToggleEdit: Props["onToggleEdit"];
  onToggleSensitive: Props["onToggleSensitive"];
};

/** The ticked row's field list: ordinary fields follow its View with an Edit checkbox each, and sensitive fields have their own View and Edit. */
function FieldsButton({
  object,
  scope,
  rowLabel,
  ticks,
  disabled,
  onToggleEdit,
  onToggleSensitive,
}: FieldsProps) {
  const row = rowFieldsOf(ticks, scope);
  const ordinary = object.fields.filter((field) => !field.sensitive);
  const sensitive = object.fields.filter((field) => field.sensitive);
  const listed = new Set(object.fields.map(({ name }) => name));
  const gone = [
    ...(row.edit === "*" ? [] : row.edit),
    ...row.sensitiveView,
    ...row.sensitiveEdit,
  ].filter((name, index, all) => !listed.has(name) && all.indexOf(name) === index);
  const objectName = objectLabel(object.object);
  const summary = fieldsLabel(row, object.fields);
  const checkboxLabel = (field: FieldEntry, column: MessageKey) =>
    t("settings.permissions.fieldCheckbox", {
      object: objectName,
      row: rowLabel,
      field: fieldLabel(field),
      column: t(column),
    });

  return (
    <Popover>
      <PopoverTrigger
        render={
          <Button
            type="button"
            size="xs"
            variant="outline"
            disabled={disabled}
            aria-label={t("settings.permissions.fields.open", {
              object: objectName,
              row: rowLabel,
              summary,
            })}
          />
        }
      >
        {summary}
      </PopoverTrigger>
      <PopoverContent
        align="start"
        className="subtle-scrollbar max-h-[70vh] w-[min(28rem,calc(100vw-1rem))] overflow-y-auto"
      >
        <PopoverHeader>
          <PopoverTitle>
            {t("settings.permissions.fields.title", { object: objectName, row: rowLabel })}
          </PopoverTitle>
        </PopoverHeader>
        <div className="grid grid-cols-[minmax(0,1fr)_auto_auto] items-center gap-x-3 gap-y-2">
          <span className="text-[11px] tracking-wide text-muted-foreground uppercase">
            {t("settings.permissions.fields.field")}
          </span>
          <span className="w-8 text-center text-[11px] tracking-wide text-muted-foreground uppercase">
            {t("settings.permissions.column.view")}
          </span>
          <span className="w-8 text-center text-[11px] tracking-wide text-muted-foreground uppercase">
            {t("settings.permissions.column.edit")}
          </span>
          {ordinary.map((field) => (
            <Fragment key={field.name}>
              <span className="truncate">{fieldLabel(field)}</span>
              <span className="text-center text-xs text-muted-foreground">
                {t("settings.permissions.fields.followsRow")}
              </span>
              <span className="grid place-items-center">
                <Checkbox
                  checked={row.edit === "*" || row.edit.includes(field.name)}
                  disabled={disabled}
                  aria-label={checkboxLabel(field, "settings.permissions.column.edit")}
                  onCheckedChange={(checked: boolean) => onToggleEdit(scope, field.name, checked)}
                />
              </span>
            </Fragment>
          ))}
          {sensitive.length > 0 && (
            <>
              <span className="col-span-3 border-t border-border pt-2 text-[11px] tracking-wide text-muted-foreground uppercase">
                {t("settings.permissions.fields.sensitiveHeading")}
              </span>
              {sensitive.map((field) => (
                <Fragment key={field.name}>
                  <span className="truncate">{fieldLabel(field)}</span>
                  <span className="grid place-items-center">
                    <Checkbox
                      checked={row.sensitiveView.includes(field.name)}
                      disabled={disabled}
                      aria-label={checkboxLabel(field, "settings.permissions.column.view")}
                      onCheckedChange={(checked: boolean) =>
                        onToggleSensitive(scope, "sensitiveView", field.name, checked)
                      }
                    />
                  </span>
                  <span className="grid place-items-center">
                    <Checkbox
                      checked={row.sensitiveEdit.includes(field.name)}
                      disabled={disabled}
                      aria-label={checkboxLabel(field, "settings.permissions.column.edit")}
                      onCheckedChange={(checked: boolean) =>
                        onToggleSensitive(scope, "sensitiveEdit", field.name, checked)
                      }
                    />
                  </span>
                </Fragment>
              ))}
            </>
          )}
          {gone.map((name) => (
            <span key={name} className="col-span-3 text-xs text-muted-foreground">
              {t("settings.permissions.fields.unavailable", { field: name })}
            </span>
          ))}
        </div>
      </PopoverContent>
    </Popover>
  );
}
