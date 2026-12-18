import { formatMoneyValue, weekdayDay } from "@getbroccoli/web-sdk/format";
import { Link } from "@getbroccoli/web-sdk/router";

import type { ExpenseRowPartsFragment } from "../__generated__/graphql";
import { categoryText, expenseName } from "../expenseText";
import { t } from "../i18n";
import { ExpenseStatusPill } from "../ExpenseStatusPill";

/** A claim's expenses and where each stands, each opening its page. */
export function ClaimExpenses({ expenses }: { expenses: readonly ExpenseRowPartsFragment[] }) {
  return (
    <div className="overflow-x-auto rounded-xl border border-border">
      <table className="w-full text-sm">
        <thead className="text-left text-[11px] tracking-wide text-muted-foreground uppercase">
          <tr className="border-b border-border">
            <th scope="col" className="px-4 py-3 font-medium">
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
              <th scope="row" className="px-4 py-3 text-left font-medium">
                <Link
                  to="/expenses/$expenseId"
                  params={{ expenseId: expense.id }}
                  className="[overflow-wrap:anywhere] hover:underline"
                >
                  {expenseName({
                    merchant: expense.merchant,
                    miles: expense.mileage?.miles ?? null,
                  })}
                </Link>
                {expense.status === "REJECTED" && (
                  <span className="block text-xs font-normal text-muted-foreground">
                    {t("claim.backUnderNotClaimed")}
                  </span>
                )}
              </th>
              <td className="px-4 py-3 whitespace-nowrap max-sm:hidden">
                {weekdayDay(expense.spendDate)}
              </td>
              <td className="px-4 py-3 max-sm:hidden">{categoryText(expense.lines)}</td>
              <td className="px-4 py-3">
                <ExpenseStatusPill {...expense} />
              </td>
              <td className="px-4 py-3 text-right tabular-nums">
                {formatMoneyValue(expense.total)}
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
