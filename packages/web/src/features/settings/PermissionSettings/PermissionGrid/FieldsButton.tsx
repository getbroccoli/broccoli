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

import { type CatalogField, fieldLabel, fieldsLabel, selectableFields } from "../fieldsLabel";
import { objectLabel } from "../objectLabel";
import {
  rowFieldsOf,
  shownFieldsOf,
  type Scope,
  type SensitiveColumn,
  type Ticks,
} from "../profileGrid";

type ObjectEntry = PermissionSettingsQuery["permissionProfiles"]["objects"][number];

type Props = {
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

/** The ticked row's field list: ordinary fields follow its View with an Edit checkbox each, and sensitive fields have their own View and Edit. */
export function FieldsButton({
  object,
  scope,
  rowLabel,
  ticks,
  disabled,
  onToggleEdit,
  onToggleSensitive,
}: Props) {
  const shown = shownFieldsOf(ticks, scope);
  const offered = selectableFields(scope, object.fields);
  const ordinary = offered.filter((field) => !field.sensitive);
  const sensitive = offered.filter((field) => field.sensitive);
  const listed = new Set(object.fields.map(({ name }) => name));
  const gone = [
    ...(shown.edit === "*" ? [] : shown.edit),
    ...shown.sensitiveView,
    ...shown.sensitiveEdit,
  ].filter((name, index, all) => !listed.has(name) && all.indexOf(name) === index);
  const objectName = objectLabel(object.object);
  const summary = fieldsLabel(rowFieldsOf(ticks, scope), offered);
  const checkboxLabel = (field: CatalogField, column: MessageKey) =>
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
                  checked={shown.edit === "*" || shown.edit.includes(field.name)}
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
