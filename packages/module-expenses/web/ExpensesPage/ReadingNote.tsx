import { CircleNotch } from "@phosphor-icons/react";

import { t } from "../i18n";

/** Shown while the receipt is read and its fields fill in. */
export function ReadingNote() {
  return (
    <p
      role="status"
      className="flex items-center gap-2 rounded-lg bg-muted px-3 py-2 text-sm text-muted-foreground"
    >
      <CircleNotch aria-hidden className="size-4 shrink-0 animate-spin" />
      {t("newExpense.reading")}
    </p>
  );
}
