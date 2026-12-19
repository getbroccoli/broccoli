import { useQuery } from "@getbroccoli/web-sdk/data";
import { formatMoneyValue } from "@getbroccoli/web-sdk/format";
import { Link } from "@getbroccoli/web-sdk/router";

import {
  ExpenseExchangeRateDocument,
  ExpenseSettingsDocument,
  type ExpenseRowPartsFragment,
} from "../__generated__/graphql";
import { expenseCategories, expenseDay, expenseName } from "../expenseText";
import { differencePercentText, shownRate } from "../foreignText";
import { t } from "../i18n";
import { ExpenseStatusPill } from "../ExpenseStatusPill";
import { WarningChips } from "../WarningChips";

/** The card-rate warning under a flagged expense, with the live percent and the saved tolerance. */
function ForeignWarning({
  currency,
  rate,
  spendDate,
}: {
  currency: string;
  rate: string;
  spendDate: string;
}) {
  const { data: settings } = useQuery(ExpenseSettingsDocument, { fetchPolicy: "cache-first" });
  const { data: quote } = useQuery(ExpenseExchangeRateDocument, {
    variables: { currency, on: spendDate },
    fetchPolicy: "cache-first",
  });
  const reference = quote?.expenseExchangeRate;
  const tolerance = settings?.expenseSettings.foreignRateTolerancePercent;
  if (!reference || tolerance === undefined) return null;
  return (
    <span className="mt-1 block text-xs font-normal text-amber-950">
      {t("expense.foreign.differs", {
        rate: shownRate(rate),
        percent: differencePercentText(rate, reference.rate),
        tolerance: String(tolerance),
      })}
    </span>
  );
}

/** A claim's expenses and where each stands, each opening its page. */
export function ClaimExpenses({ expenses }: { expenses: readonly ExpenseRowPartsFragment[] }) {
  return (
    <div className="overflow-x-auto rounded-xl border border-border">
      <table className="w-full text-sm max-sm:table-fixed">
        <thead className="text-left text-[11px] tracking-wide text-muted-foreground uppercase">
          <tr className="border-b border-border">
            <th scope="col" className="px-4 py-3 font-medium max-sm:w-[58%]">
              {t("expenses.column.expense")}
            </th>
            <th scope="col" className="px-4 py-3 font-medium max-sm:hidden">
              {t("expenses.column.date")}
            </th>
            <th scope="col" className="px-4 py-3 font-medium max-sm:hidden">
              {t("expenses.column.category")}
            </th>
            <th scope="col" className="px-4 py-3 font-medium">
              {t("expenses.column.status")}
            </th>
            <th scope="col" className="px-4 py-3 text-right font-medium">
              {t("expenses.column.total")}
            </th>
          </tr>
        </thead>
        <tbody>
          {expenses.map((expense) => (
            <tr key={expense.id} className="border-b border-border last:border-0">
              <th scope="row" className="px-4 py-3 text-left font-medium max-sm:w-[58%]">
                <Link
                  to="/expenses/$expenseId"
                  params={{ expenseId: expense.id }}
                  className="break-words hover:underline"
                >
                  {expenseName({
                    merchant: expense.merchant,
                    miles: expense.mileage?.miles ?? null,
                  })}
                </Link>
                {expense.foreign?.flag === "DIFFERS_FROM_REFERENCE" && expense.spendDate && (
                  <ForeignWarning
                    currency={expense.foreign.currency}
                    rate={expense.foreign.rate}
                    spendDate={expense.spendDate}
                  />
                )}
                <WarningChips warnings={expense.warnings} />
                {expense.status === "REJECTED" && (
                  <span className="block text-xs font-normal text-muted-foreground">
                    {t("claim.backUnderNotClaimed")}
                  </span>
                )}
              </th>
              <td className="px-4 py-3 whitespace-nowrap max-sm:hidden">
                {expenseDay(expense.spendDate, expense.createdAt)}
              </td>
              <td className="px-4 py-3 max-sm:hidden">{expenseCategories(expense)}</td>
              <td className="px-4 py-3">
                <ExpenseStatusPill {...expense} />
              </td>
              <td className="px-4 py-3 text-right tabular-nums">
                {expense.total ? formatMoneyValue(expense.total) : ""}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
      <p className="px-4 py-3 text-xs text-muted-foreground">
        {expenses.length === 1
          ? t("expenses.countOne")
          : t("expenses.count", { count: String(expenses.length) })}
      </p>
    </div>
  );
}
