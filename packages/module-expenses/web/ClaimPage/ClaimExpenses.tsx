import { useQuery } from "@getbroccoli/web-sdk/data";
import { Link } from "@getbroccoli/web-sdk/router";

import {
  ExpenseExchangeRateDocument,
  ExpenseSettingsDocument,
  type ExpenseRowPartsFragment,
} from "../__generated__/graphql";
import { expenseCategories, expenseDay, expenseName } from "../expenseText";
import { differencePercentText, shownRate } from "../foreignText";
import { t } from "../i18n";
import { openedFrom } from "../listOrigin";
import { ExpenseStatusPill } from "../ExpenseStatusPill";
import { PaidAmount } from "../PaidAmount";
import { SameReceiptChips } from "../SameReceiptChips";
import { WarningChips } from "../WarningChips";

/** The card-rate warning under a flagged expense, with the live percent and the saved tolerance. */
function ForeignWarning({
  currency,
  into,
  rate,
  spendDate,
}: {
  currency: string;
  into: string;
  rate: string;
  spendDate: string;
}) {
  const { data: settings } = useQuery(ExpenseSettingsDocument, { fetchPolicy: "cache-first" });
  const { data: quote } = useQuery(ExpenseExchangeRateDocument, {
    variables: { currency, on: spendDate, into },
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

type Props = {
  claim: { id: string; title: string };
  expenses: readonly ExpenseRowPartsFragment[];
};

/** A claim's expenses and where each stands, each opening its page. */
export function ClaimExpenses({ claim, expenses }: Props) {
  return (
    <div className="@container overflow-x-auto rounded-xl border border-border">
      <table className="w-full text-sm">
        <thead className="text-left text-[11px] tracking-wide text-muted-foreground uppercase">
          <tr className="border-b border-border">
            <th scope="col" className="px-4 py-3 font-medium">
              {t("expenses.column.expense")}
            </th>
            <th scope="col" className="px-4 py-3 font-medium @max-md:hidden">
              {t("expenses.column.date")}
            </th>
            <th scope="col" className="px-4 py-3 font-medium @max-md:hidden">
              {t("expenses.column.category")}
            </th>
            <th scope="col" className="px-4 py-3 font-medium @max-xl:hidden">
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
                  state={openedFrom({ expensesClaim: claim })}
                  className="wrap-anywhere hover:underline"
                >
                  {expenseName(expense)}
                </Link>
                {expense.foreign?.flag === "DIFFERS_FROM_REFERENCE" && expense.spendDate && (
                  <ForeignWarning
                    currency={expense.foreign.currency}
                    into={expense.currency}
                    rate={expense.foreign.rate}
                    spendDate={expense.spendDate}
                  />
                )}
                <WarningChips warnings={claimWarnings(expense)} />
                <SameReceiptChips sameReceipts={expense.sameReceipts} />
                {expense.status === "REJECTED" && (
                  <span className="block text-xs font-normal text-muted-foreground">
                    {t("claim.backUnderNotClaimed")}
                  </span>
                )}
                <div className="mt-1 @xl:hidden">
                  <ExpenseStatusPill {...expense} />
                </div>
              </th>
              <td className="px-4 py-3 whitespace-nowrap @max-md:hidden">
                {expenseDay(expense.spendDate, expense.createdAt)}
              </td>
              <td className="px-4 py-3 @max-md:hidden">{expenseCategories(expense)}</td>
              <td className="px-4 py-3 @max-xl:hidden">
                <ExpenseStatusPill {...expense} />
              </td>
              <td className="px-4 py-3 text-right tabular-nums">
                <PaidAmount expense={expense} />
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

/** A rejected expense pays nothing here, so what its limit leaves to pay is not shown. */
function claimWarnings({ status, warnings }: ExpenseRowPartsFragment) {
  return status === "REJECTED" ? warnings.filter(({ code }) => code !== "CUT_TO_LIMIT") : warnings;
}
