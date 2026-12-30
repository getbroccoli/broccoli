import { Button } from "@getbroccoli/web-sdk/ui";

import { t } from "./i18n";

/** Shown when a table's query failed. */
export function loadFailedNotice(
  failed: unknown,
  refetch: () => unknown,
  text = t("expenses.loadFailed"),
) {
  if (!failed) return undefined;
  return (
    <p className="px-3 py-1 text-sm text-muted-foreground">
      {text}{" "}
      <Button variant="link" onClick={() => void refetch()}>
        {t("expenses.retry")}
      </Button>
    </p>
  );
}
