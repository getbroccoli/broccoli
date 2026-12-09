import { Checkbox } from "@getbroccoli/web-sdk/ui";

import { t } from "@/i18n";

import { isAvailable, isCovered, type RecordAction, type Scope, type Ticks } from "../profileGrid";

type Props = {
  /** The object's label, as the grid's heading shows it. */
  object: string;
  /** The row's label, such as All reports. */
  row: string;
  scope: Scope;
  action: RecordAction;
  /** The column's label, such as View or Edit. */
  column: string;
  ticks: Ticks;
  disabled: boolean;
  onToggle: (scope: Scope, action: RecordAction, checked: boolean) => void;
};

/** One grid cell: ticked when the row holds the action, and greyed while checked when a wider row covers it; the grid refuses a cell it cannot offer. */
export function PermissionCell({
  object,
  row,
  scope,
  action,
  column,
  ticks,
  disabled,
  onToggle,
}: Props) {
  const available = isAvailable(scope, action);
  const covered = isCovered(ticks, scope, action);
  const ticked = available && (ticks[scope] ?? []).includes(action);

  return (
    <td className="px-1 py-3 text-center sm:px-3">
      <Checkbox
        checked={ticked || covered}
        disabled={disabled || covered || !available}
        aria-label={t("settings.permissions.cell", { object, row, column })}
        onCheckedChange={(checked: boolean) => onToggle(scope, action, checked)}
      />
    </td>
  );
}
