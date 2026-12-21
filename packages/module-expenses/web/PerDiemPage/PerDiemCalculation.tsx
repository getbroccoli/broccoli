import { useQuery } from "@getbroccoli/web-sdk/data";
import { formatMoneyValue } from "@getbroccoli/web-sdk/format";
import { Skeleton } from "@getbroccoli/web-sdk/ui";

import { PerDiemQuoteDocument } from "../__generated__/graphql";
import { type Money, quoteFailureText } from "../expenseText";
import { t } from "../i18n";

import { PerDiemPeriodRow } from "./PerDiemPeriodRow";
import {
  type PerDiemDay,
  perDiemInput,
  type PerDiemLine,
  perDiemRows,
  type PerDiemValues,
} from "./perDiemValues";

type Props = {
  values: PerDiemValues;
  /** The lines and total the trip was saved with; null asks for today's price instead. */
  stored: { lines: readonly PerDiemLine[]; total: Money | null } | null;
  disabled: boolean;
  onDayChange: (index: number, day: PerDiemDay) => void;
};

/** What the trip pays, one line per 24 hours from leaving, each with its place and meals. */
export function PerDiemCalculation({ values, stored, disabled, onDayChange }: Props) {
  const quote = usePerDiemQuote(values, stored !== null);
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
      {!stored && quote.error && (
        <p role="alert" className="text-sm text-destructive">
          {t("perDiem.quoteFailed", { message: quoteFailureText(quote.error) })}
        </p>
      )}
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
            <span>{formatMoneyValue(total)}</span>
          </p>
          <TaxCard lines={lines} total={total} />
        </>
      )}
      <p className="text-xs text-muted-foreground">
        {values.placeId ? t("perDiem.rulesAbroad") : t("perDiem.rulesUk")}
      </p>
    </section>
  );
}

function usePerDiemQuote(values: PerDiemValues, skip: boolean) {
  const input = perDiemInput(values);
  const { data, previousData, error } = useQuery(PerDiemQuoteDocument, {
    // The description doesn't change the price, so typing it asks for no new quote.
    variables: { input: { ...input!, description: null } },
    skip: skip || input === null,
  });
  const asked = !skip && input !== null;
  return {
    asked,
    error: asked ? error : undefined,
    // The last price stays up while the next one loads, so the lines don't blink.
    priced: asked && !error ? (data ?? previousData)?.perDiemQuote : undefined,
  };
}

function TaxCard({ lines, total }: { lines: readonly PerDiemLine[]; total: Money }) {
  const taxable = lines.reduce((sum, line) => sum + BigInt(line.taxable.minor), 0n);
  const money = (minor: bigint) =>
    formatMoneyValue({ minor: `${minor}`, currency: total.currency });
  const allowed = money(BigInt(total.minor) - taxable);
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
          ? t("perDiem.withinHmrcBody", { amount: allowed })
          : t("perDiem.taxableBody", { amount: allowed })}
      </p>
    </div>
  );
}
