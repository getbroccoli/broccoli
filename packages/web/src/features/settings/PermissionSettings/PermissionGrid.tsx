import { Checkbox } from "@broccoli/web-sdk/ui";

import type { PermissionSettingsQuery } from "@/__generated__/graphql";
import { t, type MessageKey } from "@/i18n";

import { objectLabel } from "./objectLabel";
import { isAvailable, isCovered, type RecordAction, type Scope, type Ticks } from "./profileGrid";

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

type Props = {
  object: ObjectEntry;
  ticks: Ticks;
  disabled: boolean;
  onToggle: (scope: Scope, action: RecordAction, checked: boolean) => void;
};

/** One object's grid: a row per who, a column per action it supports; a covered tick is grey and cannot change. */
export function PermissionGrid({ object, ticks, disabled, onToggle }: Props) {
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
                {t(label)}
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
