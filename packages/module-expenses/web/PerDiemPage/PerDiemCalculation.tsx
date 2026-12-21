import { useQuery } from "@getbroccoli/web-sdk/data";
import { formatMoneyValue } from "@getbroccoli/web-sdk/format";
import { Skeleton } from "@getbroccoli/web-sdk/ui";

import { PerDiemQuoteDocument } from "../__generated__/graphql";
import { type Money, quoteFailureText } from "../expenseText";
import { t } from "../i18n";

import { type PerDiemRow, PerDiemPeriodRow } from "./PerDiemPeriodRow";
import {
  type PerDiemDay,
  perDiemDays,
  perDiemInput,
  perDiemPeriods,
  type PerDiemValues,
} from "./perDiemValues";

type Props = {
  values: PerDiemValues;
  /** The lines and total the trip was saved with; null asks for today's price instead. */
  stored: { lines: readonly StoredLine[]; total: Money | null } | null;
  disabled: boolean;
  onDayChange: (index: number, day: PerDiemDay) => void;
};

export type StoredLine = { amount: Money; taxable: Money; original?: Money | null };

type PricedLine = PerDiemRow & { taxable: Money };

/** What the trip pays, one line per 24 hours from leaving, each with its place and meals. */
export function PerDiemCalculation({ values, stored, disabled, onDayChange }: Props) {
  const quote = usePerDiemQuote(values, stored !== null);
  const periods = perDiemPeriods(values.leaveAt, values.returnAt);
  const days = perDiemDays(values);
  const lines: readonly PricedLine[] = stored
    ? stored.lines.map((line, index) => ({ ...(periods[index] ?? NO_PERIOD), ...line }))
    : (quote.priced?.lines ?? []);
  const total = stored ? stored.total : quote.priced?.total;
  const abroad = values.placeId !== null || days.some(({ placeId }) => placeId !== null);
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
      {!stored && quote.asked && !quote.error && !quote.priced && (
        <Skeleton className="h-24 rounded-lg" />
      )}
      {lines.length > 0 && total && (
        <>
          <ul className="flex flex-col gap-3">
            {lines.map((line, index) => (
              <PerDiemPeriodRow
                key={line.start}
                row={line}
                day={days[index] ?? { placeId: values.placeId, meals: values.meals }}
                showPlace={abroad}
                disabled={disabled}
                onChange={(day) => onDayChange(index, day)}
              />
            ))}
          </ul>
          <p className="flex justify-between border-t border-border pt-2 text-sm font-semibold tabular-nums">
            <span>{t("perDiem.total")}</span>
            <span>{formatMoneyValue(total)}</span>
          </p>
          <p className="text-sm text-muted-foreground">{taxableText(lines, total.currency)}</p>
        </>
      )}
      <p className="text-xs text-muted-foreground">
        {values.placeId ? t("perDiem.rulesAbroad") : t("perDiem.rulesUk")}
      </p>
    </section>
  );
}

const NO_PERIOD = { start: "", end: "" };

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

function taxableText(lines: readonly PricedLine[], currency: string): string {
  const minor = lines.reduce((sum, line) => sum + BigInt(line.taxable.minor), 0n);
  if (minor === 0n) return t("perDiem.withinHmrc");
  return t("perDiem.taxable", { amount: formatMoneyValue({ minor: `${minor}`, currency }) });
}
