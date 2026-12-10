import { Checkbox, cn } from "@getbroccoli/web-sdk/ui";

import { t } from "@/i18n";

import type { SensitiveFieldChoice } from "../PermissionSettings/sensitiveFieldChoice";

/** One profile the drawer offers the field to, and the choice it holds now. */
export type SensitiveProfileRow = {
  key: string;
  label: string;
  choice: SensitiveFieldChoice;
  /** Whether the profile views the record type, so the field may be named on its rows. */
  viewsRecords: boolean;
  /** A deactivated profile still naming the field, so it can be unticked; it gives nothing meanwhile. */
  deactivated: boolean;
};

type Props = {
  rows: readonly SensitiveProfileRow[];
  recordLabel: string;
  disabled: boolean;
  inactive: boolean;
  onChange: (key: string, choice: SensitiveFieldChoice) => void;
};

/** The line of one profile: its name, then its View and Edit, as the permission grid's field list. */
const LINE =
  "grid grid-cols-[minmax(0,1fr)_2rem_2rem] items-center gap-x-3 border-b border-border py-1.5 last:border-0";

/** Who sees it: the field's View and Edit on each profile, with the owner note under the list. */
export function SensitiveFieldList({ rows, recordLabel, disabled, inactive, onChange }: Props) {
  return (
    <div className="flex flex-col gap-2">
      <p className="text-sm font-medium">{t("settings.customFields.sensitiveWho")}</p>
      <div className="rounded-lg border border-border bg-muted/30 px-3 py-2 text-sm">
        <div className={cn(LINE, "text-[11px] tracking-wide text-muted-foreground uppercase")}>
          <span>{t("settings.customFields.sensitiveWho")}</span>
          <span className="text-center">{t("settings.permissions.column.view")}</span>
          <span className="text-center">{t("settings.permissions.column.edit")}</span>
        </div>
        {rows.map((row) => (
          <div key={row.key} className={LINE}>
            <span className="min-w-0">
              <span className="block truncate">{row.label}</span>
              {row.deactivated && (
                <span className="block text-xs text-muted-foreground">
                  {t("settings.permissions.status.deactivated")}
                </span>
              )}
              {!row.viewsRecords && (
                <span className="block text-xs text-muted-foreground">
                  {t("settings.customFields.sensitiveNoView", { record: recordLabel })}
                </span>
              )}
            </span>
            <span className="grid place-items-center">
              <Checkbox
                checked={row.choice.view}
                disabled={disabled || !row.viewsRecords}
                aria-label={checkboxLabel(row.label, "settings.permissions.column.view")}
                onCheckedChange={(checked: boolean) =>
                  onChange(row.key, { view: checked, edit: checked ? row.choice.edit : false })
                }
              />
            </span>
            <span className="grid place-items-center">
              <Checkbox
                checked={row.choice.edit}
                disabled={disabled || !row.viewsRecords}
                aria-label={checkboxLabel(row.label, "settings.permissions.column.edit")}
                onCheckedChange={(checked: boolean) =>
                  onChange(row.key, { view: checked || row.choice.view, edit: checked })
                }
              />
            </span>
          </div>
        ))}
        <p className="pt-2 text-xs text-muted-foreground">
          {inactive
            ? t("settings.customFields.sensitiveInactive")
            : t("settings.customFields.sensitiveOwnerNote")}
        </p>
      </div>
    </div>
  );
}

function checkboxLabel(
  profile: string,
  column: "settings.permissions.column.view" | "settings.permissions.column.edit",
): string {
  return t("settings.customFields.sensitiveCheckbox", { profile, column: t(column) });
}
