import { formatMoneyValue } from "@getbroccoli/web-sdk/format";

import type { ExpenseRowPartsFragment } from "./__generated__/graphql";
import { t } from "./i18n";

/** What an expense pays, with its own total under it when a limit cut it. */
export function PaidAmount({
  expense: { total, pays },
}: {
  expense: Pick<ExpenseRowPartsFragment, "total" | "pays">;
}) {
  if (!total) return null;
  return (
    <>
      {formatMoneyValue(pays ?? total)}
      {pays && (
        <span className="block text-xs whitespace-nowrap text-muted-foreground">
          {t("claim.paidOf", { total: formatMoneyValue(total) })}
        </span>
      )}
    </>
  );
}
