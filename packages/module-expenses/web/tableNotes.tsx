import { Button } from "@getbroccoli/web-sdk/ui";

import { t } from "./i18n";

/** Shown when a table's query failed. */
export function loadFailedNotice(failed: unknown, refetch: () => unknown) {
  if (!failed) return undefined;
  return (
    <p className="text-sm text-muted-foreground">
      {t("expenses.loadFailed")}{" "}
      <Button variant="link" onClick={() => void refetch()}>
        {t("expenses.retry")}
      </Button>
    </p>
  );
}

/** One row, or the counted label, once the page has loaded. */
export function countLabel(
  rows: readonly unknown[] | undefined,
  one: string,
  many: (count: string) => string,
): string | undefined {
  if (!rows) return undefined;
  return rows.length === 1 ? one : many(String(rows.length));
}
