import { useQuery } from "@getbroccoli/web-sdk/data";
import { formatMoneyValue } from "@getbroccoli/web-sdk/format";
import { Skeleton } from "@getbroccoli/web-sdk/ui";

import { PerDiemQuoteDocument } from "../__generated__/graphql";
import { type Money, quoteFailureText, refusedFields } from "../expenseText";
import { t } from "../i18n";

import { PerDiemPeriodRow } from "./PerDiemPeriodRow";
import { conversionText } from "./perDiemText";
import {
  type PerDiemDay,
  perDiemInput,
  type PerDiemLine,
  perDiemRows,
  type PerDiemValues,
} from "./perDiemValues";

type Props = {
  values: PerDiemValues;
  /** The saved trip, whose currency the quote keeps; none for a new one. */
  expenseId?: string;
  /** The lines and total the trip was saved with; null asks for today's price instead. */
  stored: { lines: readonly PerDiemLine[]; total: Money | null } | null;
  disabled: boolean;
  onDayChange: (index: number, day: PerDiemDay) => void;
};

/** What the trip pays, one line per 24 hours from leaving, each with its place and meals. */
export function PerDiemCalculation({ values, expenseId, stored, disabled, onDayChange }: Props) {
  const quote = usePerDiemQuote(values, expenseId, stored !== null);
  const lines = stored ? stored.lines : (quote.priced?.lines ?? []);
  // The rows come from the form, so a refused quote keeps the place and meals that caused it.
  const rows = perDiemRows(values, lines);
  const total = stored ? stored.total : quote.priced?.total;
  const abroad = values.placeId !== null || rows.some(({ day }) => day.placeId !== null);
  return (
    <section
      aria-labelledby="per-diem-calculation"
      className="flex flex-col gap-3 rounded-xl border border-border p-4"
    >
      <h2 id="per-diem-calculation" className="text-[15px] font-semibold">
        {t("perDiem.calculation")}
      </h2>
      {!stored && !quote.asked && (
        <p className="text-sm text-muted-foreground">{t("perDiem.fillTimes")}</p>
      )}
      {!stored && quote.error && <QuoteFailure error={quote.error} />}
      {rows.length > 0 && (
        <ul className="flex flex-col gap-3">
          {rows.map((row, index) => (
            <PerDiemPeriodRow
              key={row.start}
              row={row}
              showPlace={abroad}
              disabled={disabled}
              onChange={(day) => onDayChange(index, day)}
            />
          ))}
        </ul>
      )}
      {!stored && quote.asked && !quote.error && !quote.priced && (
        <Skeleton className="h-12 rounded-lg" />
      )}
      {lines.length > 0 && total && (
        <>
          <p className="flex justify-between border-t border-border pt-2 text-sm font-semibold tabular-nums">
            <span>{t("calculation.youGet")}</span>
            <span className="text-lg">{formatMoneyValue(total)}</span>
          </p>
          {!stored && quote.priced && quote.priced.conversions.length > 0 && (
            <p className="text-xs text-muted-foreground">
              {conversionText(quote.priced.conversions, total.currency)}
            </p>
          )}
          <TaxCard lines={lines} total={total} />
        </>
      )}
      {/* Saved lines carry no parts, so the rules explain their amounts instead. */}
      {!lines.some(({ parts }) => parts) && (
        <p className="text-xs text-muted-foreground">
          {values.placeId ? t("perDiem.rulesAbroad") : t("perDiem.rulesUk")}
        </p>
      )}
    </section>
  );
}

function usePerDiemQuote(values: PerDiemValues, expenseId: string | undefined, skip: boolean) {
  const asked = !skip && values.leaveAt !== "" && values.returnAt !== "";
  const { data, previousData, error } = useQuery(PerDiemQuoteDocument, {
    // The description doesn't change the price, so typing it asks for no new quote.
    variables: { input: { ...perDiemInput(values), description: null }, expenseId },
    skip: !asked,
  });
  return {
    asked,
    error: asked ? error : undefined,
    // The last price stays up while the next one loads, so the lines don't blink.
    priced: asked && !error ? (data ?? previousData)?.perDiemQuote : undefined,
  };
}

/** A trip that pays nothing is an answer, not a failure, so it is not shown as one. */
function QuoteFailure({ error }: { error: Parameters<typeof quoteFailureText>[0] }) {
  const paysNothing = refusedFields(error).some(
    ({ field, code }) => field === "returnAt" && code === "amount",
  );
  if (paysNothing)
    return <p className="text-sm text-muted-foreground">{t("perDiem.paysNothing")}</p>;
  return (
    <p role="alert" className="text-sm text-destructive">
      {t("perDiem.quoteFailed", { message: quoteFailureText(error) })}
    </p>
  );
}

function TaxCard({ lines, total }: { lines: readonly PerDiemLine[]; total: Money }) {
  const taxable = lines.reduce((sum, line) => sum + BigInt(line.taxable.minor), 0n);
  const money = (minor: bigint) =>
    formatMoneyValue({ minor: `${minor}`, currency: total.currency });
  const taxFree = money(BigInt(total.minor) - taxable);
  return (
    <div className="flex flex-col gap-1 rounded-xl border border-border p-4 text-sm">
      <p className="text-[11px] font-medium tracking-wide text-muted-foreground uppercase">
        {t("perDiem.tax")}
      </p>
      <p className="font-semibold">
        {taxable === 0n
          ? t("perDiem.withinHmrc")
          : t("perDiem.taxableTitle", { amount: money(taxable) })}
      </p>
      <p className="text-muted-foreground">
        {taxable === 0n
          ? t("perDiem.withinHmrcBody", { amount: formatMoneyValue(total) })
          : t("perDiem.taxableBody", { amount: taxFree })}
      </p>
    </div>
  );
}
