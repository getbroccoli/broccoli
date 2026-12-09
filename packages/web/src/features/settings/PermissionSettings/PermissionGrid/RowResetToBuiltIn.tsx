import { Button } from "@broccoli/web-sdk/ui";

import { t } from "@/i18n";

import type { Scope } from "../profileGrid";

type Props = {
  /** The object's label, as the grid's heading shows it. */
  object: string;
  /** The row's label, such as All reports. */
  row: string;
  scope: Scope;
  disabled: boolean;
  onReset: (scope: Scope) => void;
};

/** A built-in row that differs from code: marks it Edited and resets it to code's ticks. */
export function RowResetToBuiltIn({ object, row, scope, disabled, onReset }: Props) {
  return (
    <span className="flex flex-wrap items-center gap-2">
      <span className="rounded-full bg-muted px-2 py-0.5 text-[11px] font-medium text-muted-foreground">
        {t("settings.permissions.edited")}
      </span>
      <Button
        type="button"
        variant="link"
        size="xs"
        disabled={disabled}
        aria-label={t("settings.permissions.resetRow", { object, row })}
        onClick={() => onReset(scope)}
      >
        {t("settings.permissions.reset")}
      </Button>
    </span>
  );
}
