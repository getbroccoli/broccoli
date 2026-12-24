import { useQuery } from "@getbroccoli/web-sdk/data";
import { formatMoneyValue } from "@getbroccoli/web-sdk/format";
import { Skeleton } from "@getbroccoli/web-sdk/ui";

import {
  MileageQuoteDocument,
  type MileageQuoteInput,
  type MileageQuoteQuery,
} from "../__generated__/graphql";
import { t } from "../i18n";
import { type Money, quoteFailureText, refusedFields } from "../expenseText";
import { bandsMatchingQuote, higherRateFill, mileageLineLabel, milesLabel } from "../mileageText";

type StoredLine = {
  id: string;
  miles: string | null;
  ratePence: number | null;
  amount: Money;
};

type Props = {
  /** Null while the form is not a journey yet, so the quote stays unasked. */
  input: MileageQuoteInput | null;
  /** A claimed journey shows the lines it was priced at, not a later rate. */
  claimed: boolean;
  stored: readonly StoredLine[];
  storedTotal: Money | null;
};

type ShownLine = {
  key: string;
  label: string;
  ratePence: number;
  amount: Money;
};

/** The priced bands and where the journey sits against 10,000 miles this tax year. */
export function MileageAmount({ input, claimed, stored, storedTotal }: Props) {
  const quote = useQuery(MileageQuoteDocument, {
    variables: { input: input! },
    skip: input === null,
    // Claimed miles and today's rates change this preview, and no nudge names it.
    fetchPolicy: "network-only",
  });
  const priced = input ? quote.data?.mileageQuote : undefined;
  const vehicle = input?.vehicle ?? "CAR_OR_VAN";
  const paysNothing = quote.error !== undefined && refusedForPayingNothing(quote.error);
  // The saved amounts would promise money the journey no longer pays.
  const saved = paysNothing && !claimed ? [] : stored;
  const lines = shownLines(saved, priced, claimed || !priced, vehicle);
  const total = claimed || !priced ? storedTotal : priced.total;
  const above = priced?.lines.find((line) => line.band === "ABOVE");
  if (lines.length === 0 && !priced && !paysNothing) {
    if (!input) return null;
    if (quote.loading) return <Skeleton className="h-40 rounded-xl" />;
    return quote.error ? <QuoteFailure error={quote.error} /> : null;
  }

  return (
    <aside className="flex min-w-0 flex-col gap-4">
      <h2 className="text-[15px] font-semibold">{t("mileage.amount")}</h2>
      {lines.length > 0 && total && <AmountTable lines={lines} total={total} />}
      {priced && vehicle === "CAR_OR_VAN" && <MilesSince quote={priced} above={above} />}
      {paysNothing && !claimed && (
        <p className="text-sm text-muted-foreground">{t("mileage.milesAmount")}</p>
      )}
      {quote.error && !paysNothing && <QuoteFailure error={quote.error} />}
    </aside>
  );
}

type QuoteError = Parameters<typeof quoteFailureText>[0];

function refusedForPayingNothing(error: QuoteError): boolean {
  return refusedFields(error).some(({ field, code }) => field === "miles" && code === "amount");
}

function QuoteFailure({ error }: { error: QuoteError }) {
  return (
    <p role="alert" className="text-sm text-destructive">
      {t("mileage.quoteFailed", { message: quoteFailureText(error) })}
    </p>
  );
}

function shownLines(
  stored: readonly StoredLine[],
  priced: MileageQuoteQuery["mileageQuote"] | undefined,
  useStored: boolean,
  vehicle: MileageQuoteInput["vehicle"],
): ShownLine[] {
  const kept = stored.filter(
    (line): line is StoredLine & { miles: string; ratePence: number } =>
      line.miles !== null && line.ratePence !== null,
  );
  if (useStored) {
    const bands = bandsMatchingQuote(
      kept.map((line) => line.miles),
      priced?.lines,
    );
    return kept.map((line, index) => ({
      key: line.id,
      label: mileageLineLabel(bands[index] ?? null, line.miles, vehicle),
      ratePence: line.ratePence,
      amount: line.amount,
    }));
  }
  return (priced?.lines ?? []).map((line, index) => ({
    key: `${line.band}-${index}`,
    label: mileageLineLabel(line.band, line.miles, vehicle),
    ratePence: line.ratePence,
    amount: line.amount,
  }));
}

type TableProps = { lines: readonly ShownLine[]; total: Money };

function AmountTable({ lines, total }: TableProps) {
  return (
    <div className="rounded-xl border border-border">
      <table className="w-full text-sm">
        <thead className="text-left text-[11px] tracking-wide text-muted-foreground uppercase">
          <tr>
            <th scope="col" className="px-4 py-2 font-medium">
              {t("mileage.column.miles")}
            </th>
            <th scope="col" className="px-3 py-2 text-right font-medium">
              {t("mileage.column.rate")}
            </th>
            <th scope="col" className="px-4 py-2 text-right font-medium">
              {t("mileage.column.amount")}
            </th>
          </tr>
        </thead>
        <tbody>
          {lines.map((line) => (
            <tr key={line.key} className="border-t border-border">
              <th
                scope="row"
                className="px-4 py-2.5 text-left font-normal [overflow-wrap:anywhere]"
              >
                {line.label}
              </th>
              <td className="px-3 py-2.5 text-right whitespace-nowrap tabular-nums">
                {t("mileage.ratePence", { pence: String(line.ratePence) })}
              </td>
              <td className="px-4 py-2.5 text-right whitespace-nowrap tabular-nums">
                {formatMoneyValue(line.amount)}
              </td>
            </tr>
          ))}
        </tbody>
        <tfoot>
          <tr className="border-t border-border font-medium">
            <th scope="row" className="px-4 py-2.5 text-left">
              {t("calculation.youGet")}
            </th>
            <td />
            <td className="px-4 py-2.5 text-right whitespace-nowrap tabular-nums">
              {formatMoneyValue(total)}
            </td>
          </tr>
        </tfoot>
      </table>
    </div>
  );
}

type SinceProps = {
  quote: MileageQuoteQuery["mileageQuote"];
  above: MileageQuoteQuery["mileageQuote"]["lines"][number] | undefined;
};

function MilesSince({ quote, above }: SinceProps) {
  const year = quote.taxYearStart.slice(0, 4);
  return (
    <div className="flex flex-col gap-2 rounded-xl border border-border px-4 py-3">
      <p className="text-[11px] tracking-wide text-muted-foreground uppercase">
        {t("mileage.since", { year })}
      </p>
      <div className="flex items-baseline justify-between gap-3">
        <p className="text-lg font-semibold tabular-nums">
          {t("mileage.counter", {
            before: milesLabel(quote.milesBefore),
            after: milesLabel(quote.milesAfter),
          })}
        </p>
        <p className="text-right text-xs text-muted-foreground">{t("mileage.higher")}</p>
      </div>
      <div className="h-1.5 overflow-hidden rounded-full bg-muted">
        <div
          className="h-full rounded-full bg-emerald-600"
          style={{ width: `${higherRateFill(quote.milesAfter)}%` }}
        />
      </div>
      {above && quote.lines.some(({ band }) => band === "FIRST") && (
        <p className="text-sm text-muted-foreground">
          {t("mileage.crosses", {
            miles: milesLabel(above.miles),
            pence: String(above.ratePence),
          })}
        </p>
      )}
    </div>
  );
}
