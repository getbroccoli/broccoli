import { memo } from "react";

import { t } from "../../copy";
import { Checkbox } from "../checkbox";

type Props = {
  id: string;
  /** What the checkbox's label calls the row. */
  name: string;
  checked: boolean;
  canSelect: boolean;
  disabled: boolean | undefined;
  onToggle: (ids: string[], checked: boolean) => void;
};

/**
 * A row's checkbox, or its empty place, which keeps a row nobody can pick in line. Drawn again only
 * when its own props change: a checkbox searches the page for its label on every draw, which slows
 * a long table down.
 */
export const RowCheckbox = memo(function RowCheckbox({
  id,
  name,
  checked,
  canSelect,
  disabled,
  onToggle,
}: Props) {
  if (!canSelect) return <span className="size-4 shrink-0" />;
  return (
    <Checkbox
      aria-label={t("table.selectRow", { name })}
      checked={checked}
      disabled={disabled}
      onCheckedChange={(checked) => onToggle([id], checked)}
    />
  );
});
