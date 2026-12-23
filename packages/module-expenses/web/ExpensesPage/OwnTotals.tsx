import { useQuery } from "@getbroccoli/web-sdk/data";
import { formatMoneyValue } from "@getbroccoli/web-sdk/format";

import { MyExpenseTotalsDocument } from "../__generated__/graphql";
import type { Money } from "../expenseText";
import { t } from "../i18n";

/** The person's money: to claim, on its way and paid this year. Nothing until it is read. */
export function OwnTotals() {
  const { data } = useQuery(MyExpenseTotalsDocument, {
    // The server computes these sums, and this tab's own save on another page sends no nudge.
    fetchPolicy: "cache-and-network",
  });
  if (!data) return null;
  const { toClaim, onItsWay, paid } = data.myExpenseTotals;

  return (
    <dl className="mb-6 grid rounded-xl border border-border max-sm:divide-y max-sm:divide-border sm:grid-cols-3 sm:gap-4 sm:border-0">
      <Total
        label={t("expenses.totals.toClaim")}
        money={toClaim.total}
        note={
          toClaim.count === 1
            ? t("expenses.totals.toClaimOne")
            : t("expenses.totals.toClaimCount", { count: String(toClaim.count) })
        }
      />
      <Total
        label={t("expenses.totals.onItsWay")}
        money={onItsWay.total}
        note={
          onItsWay.count === 1
            ? t("expenses.totals.onItsWayOne")
            : t("expenses.totals.onItsWayCount", { count: String(onItsWay.count) })
        }
      />
      <Total
        label={t("expenses.totals.paid")}
        money={paid.total}
        note={t("expenses.totals.paidSince")}
      />
    </dl>
  );
}

function Total({ label, money, note }: { label: string; money: Money; note: string }) {
  return (
    <div className="grid grid-cols-[1fr_auto] items-center gap-x-4 px-4 py-3 sm:grid-cols-1 sm:gap-y-1 sm:rounded-xl sm:border sm:border-border sm:py-4">
      <dt className="text-[13px] font-medium">{label}</dt>
      <dd className="text-lg font-semibold tracking-tight tabular-nums max-sm:col-start-2 max-sm:row-span-2 max-sm:row-start-1 sm:text-[26px] sm:leading-tight">
        {formatMoneyValue(money)}
      </dd>
      <dd className="text-xs text-muted-foreground">{note}</dd>
    </div>
  );
}
