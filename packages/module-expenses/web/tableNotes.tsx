import { Button, type DataTablePager } from "@getbroccoli/web-sdk/ui";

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

/** The table's pager for a list that keeps its cursor in the address. */
export function cursorPager(
  pageInfo: { hasNextPage: boolean; endCursor?: string | null } | undefined,
  after: string | undefined,
  onAfter: (after: string | undefined) => void,
): DataTablePager | undefined {
  if (!pageInfo) return undefined;
  const next = pageInfo.endCursor;
  return {
    hasNextPage: pageInfo.hasNextPage,
    isFirstPage: !after,
    onNext: next ? () => onAfter(next) : undefined,
    onFirst: () => onAfter(undefined),
  };
}

/** `countLabel` for a table of claims, such as "3 claims". */
export function claimCountLabel(
  claims: readonly unknown[] | undefined,
  pager?: DataTablePager,
): string | undefined {
  return countLabel(
    claims,
    t("management.claimsCountOne"),
    (count) => t("management.claimsCount", { count }),
    pager,
  );
}

/** One row, or the counted label, once loaded; nothing for one page of a longer list. */
export function countLabel(
  rows: readonly unknown[] | undefined,
  one: string,
  many: (count: string) => string,
  pager?: DataTablePager,
): string | undefined {
  if (!rows || pager?.hasNextPage || pager?.isFirstPage === false) return undefined;
  return rows.length === 1 ? one : many(String(rows.length));
}
