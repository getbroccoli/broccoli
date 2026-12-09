import { Button } from "@getbroccoli/web-sdk/ui";

import { t } from "@/i18n";

type Props = {
  /** The reset button's accessible name, naming the row it resets. */
  label: string;
  disabled: boolean;
  onReset: () => void;
};

/** A built-in row that differs from code: marks it Edited and puts it back to code's choice. */
export function ResetToBuiltIn({ label, disabled, onReset }: Props) {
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
        aria-label={label}
        onClick={onReset}
      >
        {t("settings.permissions.reset")}
      </Button>
    </span>
  );
}
