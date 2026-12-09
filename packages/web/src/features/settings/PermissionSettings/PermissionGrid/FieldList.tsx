import { Checkbox, cn } from "@getbroccoli/web-sdk/ui";

import type { PermissionSettingsQuery } from "@/__generated__/graphql";
import { t, type MessageKey } from "@/i18n";

import { type CatalogField, fieldLabel, selectableFields } from "../fieldsLabel";
import { objectLabel } from "../objectLabel";
import {
  isCovered,
  shownFieldsOf,
  type Scope,
  type SensitiveColumn,
  type Ticks,
} from "../profileGrid";

type ObjectEntry = PermissionSettingsQuery["permissionProfiles"]["objects"][number];

/** The columns of one line: the field, its View and its Edit, and the empty end the boards leave past them. */
const LINE =
  "grid grid-cols-[minmax(0,1fr)_2rem_2rem_minmax(0,1fr)] items-center gap-x-3 border-b border-border py-1.5";

type Props = {
  /** The list's id, which the Fields button names while it is open. */
  id: string;
  object: ObjectEntry;
  scope: Scope;
  rowLabel: string;
  ticks: Ticks;
  disabled: boolean;
  onToggleEdit: (scope: Scope, field: string, checked: boolean) => void;
  onToggleSensitive: (
    scope: Scope,
    column: SensitiveColumn,
    field: string,
    checked: boolean,
  ) => void;
};

/** The open row's field list: ordinary fields follow the row's View under a disabled tick, sensitive fields carry a badge and their own ticks, and the note says what the list changes. */
export function FieldList({
  id,
  object,
  scope,
  rowLabel,
  ticks,
  disabled,
  onToggleEdit,
  onToggleSensitive,
}: Props) {
  const offered = selectableFields(scope, object.fields);
  const ordinary = offered.filter((field) => !field.sensitive);
  const sensitive = offered.filter((field) => field.sensitive);
  const shown = shownFieldsOf(ticks, scope);
  const listed = new Set(object.fields.map(({ name }) => name));
  const gone = [
    ...(shown.edit === "*" ? [] : shown.edit),
    ...shown.sensitiveView,
    ...shown.sensitiveEdit,
  ].filter((name, index, all) => !listed.has(name) && all.indexOf(name) === index);
  const viewTicked = (ticks[scope] ?? []).includes("read") || isCovered(ticks, scope, "read");
  const objectName = objectLabel(object.object);
  const checkboxLabel = (field: CatalogField, column: MessageKey) =>
    t("settings.permissions.fieldCheckbox", {
      object: objectName,
      row: rowLabel,
      field: fieldLabel(field),
      column: t(column),
    });

  return (
    <div
      id={id}
      // The grid scrolls sideways at phone width; pinned to the box's edge at its width, a field
      // stays beside its boxes instead of scrolling away with the table.
      className="sticky left-2 flex w-[calc(100cqw_-_1rem)] flex-col rounded-lg border border-border bg-muted/30 px-3 py-2 text-sm"
    >
      <div className={cn(LINE, "text-[11px] tracking-wide text-muted-foreground uppercase")}>
        <span>{t("settings.permissions.fields.field", { row: rowLabel })}</span>
        <span className="text-center">{t("settings.permissions.column.view")}</span>
        <span className="text-center">{t("settings.permissions.column.edit")}</span>
      </div>
      {ordinary.map((field) => (
        <div key={field.name} className={LINE}>
          <span className="truncate">{fieldLabel(field)}</span>
          <span className="grid place-items-center">
            <Checkbox
              checked={viewTicked}
              disabled
              aria-label={checkboxLabel(field, "settings.permissions.column.view")}
            />
          </span>
          <span className="grid place-items-center">
            <Checkbox
              checked={shown.edit === "*" || shown.edit.includes(field.name)}
              disabled={disabled}
              aria-label={checkboxLabel(field, "settings.permissions.column.edit")}
              onCheckedChange={(checked: boolean) => onToggleEdit(scope, field.name, checked)}
            />
          </span>
        </div>
      ))}
      {sensitive.map((field) => (
        <div key={field.name} className={LINE}>
          <span className="flex min-w-0 items-center gap-2">
            <span className="truncate">{fieldLabel(field)}</span>
            <span className="shrink-0 rounded-full bg-destructive/10 px-1.5 py-0.5 text-[10.5px] font-medium text-destructive">
              {t("settings.permissions.fields.sensitiveBadge")}
            </span>
          </span>
          <span className="grid place-items-center">
            <Checkbox
              checked={shown.sensitiveView.includes(field.name)}
              disabled={disabled}
              aria-label={checkboxLabel(field, "settings.permissions.column.view")}
              onCheckedChange={(checked: boolean) =>
                onToggleSensitive(scope, "sensitiveView", field.name, checked)
              }
            />
          </span>
          <span className="grid place-items-center">
            <Checkbox
              checked={shown.sensitiveEdit.includes(field.name)}
              disabled={disabled}
              aria-label={checkboxLabel(field, "settings.permissions.column.edit")}
              onCheckedChange={(checked: boolean) =>
                onToggleSensitive(scope, "sensitiveEdit", field.name, checked)
              }
            />
          </span>
        </div>
      ))}
      {gone.map((name) => (
        <p key={name} className="border-b border-border py-1.5 text-xs text-muted-foreground">
          {t("settings.permissions.fields.unavailable", { field: name })}
        </p>
      ))}
      <p className="pt-2 text-xs text-muted-foreground">{t("settings.permissions.fields.note")}</p>
    </div>
  );
}
