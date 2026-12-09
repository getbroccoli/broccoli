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

type Props = {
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

/** One object's grid: a row per who, a column per action it supports; a covered tick is grey and cannot change, and a ticked row opens its field list. */
export function PermissionGrid({
  object,
  ticks,
  codeTicks,
  disabled,
  onResetRow,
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
          {ROWS.map(({ scope, label }) => {
            const edited = codeTicks !== undefined && isRowEdited(ticks, codeTicks, scope);
            return (
              <tr key={scope} className="border-b border-border last:border-0">
                <th scope="row" className="px-4 py-3 text-left font-semibold">
                  <div className="flex flex-col items-start gap-1.5">
                    <span>{t(label)}</span>
                    {edited && (
                      <ResetToBuiltIn
                        label={t("settings.permissions.resetRow", {
                          object: title,
                          row: t(label),
                        })}
                        disabled={disabled}
                        onReset={() => onResetRow(scope)}
                      />
                    )}
                    {object.fields.length > 0 && rowOffersFields(ticks, scope) && (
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
                {columns.map(({ action, label: columnLabel }) => (
                  <PermissionCell
                    key={action}
                    object={title}
                    row={t(label)}
                    scope={scope}
                    action={action}
                    column={t(columnLabel)}
                    ticks={ticks}
                    disabled={disabled}
                    onToggle={onToggle}
                  />
                ))}
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}
