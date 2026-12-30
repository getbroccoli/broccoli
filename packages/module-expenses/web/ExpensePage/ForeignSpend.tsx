import { useQuery } from "@getbroccoli/web-sdk/data";
import {
  dayMonthYear,
  currencyLabelOf,
  differsFromReference,
  isUsableRate,
  CURRENCY_CODES,
  formatMoneyValue,
  moneyAmountText,
} from "@getbroccoli/web-sdk/format";
import { Button, Input, Notice } from "@getbroccoli/web-sdk/ui";
import type { ReactNode } from "react";

import {
  type ExpenseReceiptHighlightField,
  ExpenseSettingsDocument,
} from "../__generated__/graphql";
import { linesSum } from "../expenseText";
import { differencePercentText, shownRate } from "../foreignText";
import { t } from "../i18n";

import { ecbDraft, type ExpenseValues, type ForeignDraft } from "./expenseValues";
import { SELECT_CLASS } from "./fieldStyles";
import { chargedDraft, companyText, rateDraft } from "./foreignDraft";
import { smallItemText } from "./priceText";
import type { ForeignPrice } from "./useForeignPrice";

type Props = {
  values: ExpenseValues;
  onChange: (values: ExpenseValues) => void;
  price: ForeignPrice;
  companyCurrency: string;
  /** Whether the saved expense waits for a rate, so it can be saved without one again. */
  waiting: boolean;
  disabled: boolean;
};

/** Currency, the foreign total and what it comes to in the company currency. */
export function ForeignSpend({
  values,
  onChange,
  price,
  companyCurrency,
  waiting,
  disabled,
}: Props) {
  const foreign = values.foreign;
  const { data: settings } = useQuery(ExpenseSettingsDocument, { fetchPolicy: "cache-first" });
  if (!foreign) return null;

  const { reference, rateShown } = price;
  const pounds =
    foreign.source === "CARD_STATEMENT"
      ? foreign.charged
      : companyText(values, foreign.currency, companyCurrency, rateShown);
  const tolerance = settings?.expenseSettings.foreignRateTolerancePercent;
  const warn =
    foreign.source === "CARD_STATEMENT" &&
    reference !== null &&
    tolerance !== undefined &&
    isUsableRate(rateShown) &&
    differsFromReference(rateShown, reference.rate, tolerance);
  const apply = (next: ForeignDraft) => onChange({ ...values, foreign: next });

  return (
    <section aria-labelledby="expense-foreign" className="flex min-w-0 flex-col gap-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 id="expense-foreign" className="text-[15px] font-semibold">
          {t("expense.foreign.section")}
        </h2>
        {!disabled && (
          <Button
            type="button"
            variant="ghost"
            size="sm"
            onClick={() => onChange({ ...values, foreign: null })}
          >
            {t("expense.foreign.domestic", { currency: domesticName(companyCurrency) })}
          </Button>
        )}
      </div>
      <div className="grid gap-3 sm:grid-cols-2">
        <Field
          label={t("expense.foreign.currency")}
          id="expense-foreign-currency"
          receiptField="CURRENCY"
        >
          <select
            id="expense-foreign-currency"
            value={foreign.currency}
            disabled={disabled}
            onChange={(event) => apply(ecbDraft(event.target.value))}
            className={SELECT_CLASS}
          >
            {currencyCodes(companyCurrency).map((code) => (
              <option key={code} value={code}>
                {currencyLabelOf(code)}
              </option>
            ))}
          </select>
        </Field>
        <Field label={t("expense.foreign.total")} id="expense-foreign-total" receiptField="TOTAL">
          <Input
            id="expense-foreign-total"
            inputMode="decimal"
            value={totalText(values)}
            readOnly={values.split}
            disabled={disabled}
            onChange={(event) => onChange(withLineAmount(values, event.target.value))}
          />
        </Field>
      </div>
      <Field label={companyLabel(companyCurrency)} id="expense-foreign-charged">
        <Input
          id="expense-foreign-charged"
          inputMode="decimal"
          value={pounds}
          disabled={disabled}
          onChange={(event) =>
            apply(
              chargedDraft(values, foreign, companyCurrency, reference?.rate, event.target.value),
            )
          }
        />
      </Field>
      <RateCopy
        values={values}
        foreign={foreign}
        price={price}
        rateLabel={t("expense.foreign.rate", {
          company: domesticName(companyCurrency),
          foreign: foreign.currency,
        })}
        disabled={disabled}
        onRate={(rate) => apply(rateDraft(foreign, reference?.rate ?? "", rate))}
        onWithoutRate={waiting ? () => apply(ecbDraft(foreign.currency)) : undefined}
      />
      {price.gap === "SMALL_ITEM" && !disabled && (
        <Notice>{smallItemText(values, rateShown, companyCurrency)}</Notice>
      )}
      {warn && reference && tolerance !== undefined && (
        <Notice>
          {t("expense.foreign.differs", {
            rate: shownRate(rateShown),
            percent: differencePercentText(rateShown, reference.rate),
            tolerance: String(tolerance),
          })}
        </Notice>
      )}
    </section>
  );
}

/** Starts a foreign receipt in euros, or dollars when the company is already euros. */
export function startForeign(values: ExpenseValues, companyCurrency: string): ExpenseValues {
  return {
    ...values,
    foreign: ecbDraft(companyCurrency === "EUR" ? "USD" : "EUR"),
  };
}

function RateCopy({
  values,
  foreign,
  price: { reference, lookup, rateShown },
  rateLabel,
  disabled,
  onRate,
  onWithoutRate,
}: {
  values: ExpenseValues;
  foreign: ForeignDraft;
  price: ForeignPrice;
  /** Says which way the rate goes, such as "How many pounds for 1 EUR". */
  rateLabel: string;
  disabled: boolean;
  onRate: (rate: string) => void;
  /** Drops a typed rate or card charge, so the expense waits for the bank's rate again. */
  onWithoutRate?: () => void;
}) {
  if (!reference) {
    const banks = foreign.source === "ECB_DAILY";
    // A typed rate stays in reach while the bank's is looked up.
    if (lookup === "PENDING" && foreign.source !== "ENTERED_RATE") return null;
    const note = noQuoteText(lookup, banks && rateShown !== "", disabled);
    return (
      <div className="flex flex-col gap-3">
        {note && <p className="text-xs text-muted-foreground">{note}</p>}
        <Field label={rateLabel} id="expense-foreign-rate">
          <Input
            id="expense-foreign-rate"
            inputMode="decimal"
            value={rateShown}
            disabled={disabled}
            onChange={(event) => onRate(event.target.value)}
          />
        </Field>
        {onWithoutRate && !banks && !disabled && (
          <Button
            type="button"
            size="sm"
            variant="outline"
            className="w-fit"
            onClick={() => {
              onWithoutRate();
              // The button goes away, so the keyboard would lose its place.
              document.getElementById("expense-foreign-rate")?.focus();
            }}
          >
            {t("expense.foreign.withoutRate")}
          </Button>
        )}
      </div>
    );
  }
  return (
    <p className="text-xs text-muted-foreground">
      {t("expense.foreign.ecbBefore", { foreign: moneyText(values, foreign.currency) })}{" "}
      <input
        id="expense-foreign-rate"
        aria-label={rateLabel}
        inputMode="decimal"
        value={rateShown}
        disabled={disabled}
        onChange={(event) => onRate(event.target.value)}
        className="mx-0.5 w-28 rounded border border-input bg-background px-1.5 py-0.5 text-sm tabular-nums focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none disabled:opacity-50"
      />
      {foreign.source === "ECB_DAILY"
        ? t("expense.foreign.ecbAfter", { rateDay: dayMonthYear(reference.rateDate) })
        : t("expense.foreign.ownAfter", {
            rateDay: dayMonthYear(reference.rateDate),
            rate: shownRate(reference.rate),
          })}
    </p>
  );
}

function Field({
  id,
  label,
  receiptField,
  children,
}: {
  id: string;
  label: string;
  /** The receipt box this field stands for, see `data-receipt-field` in ExpenseFields. */
  receiptField?: ExpenseReceiptHighlightField;
  children: ReactNode;
}) {
  return (
    <div data-receipt-field={receiptField} className="flex min-w-0 flex-col gap-1.5">
      <label htmlFor={id} className="text-sm text-muted-foreground">
        {label}
      </label>
      {children}
    </div>
  );
}

function totalText(values: ExpenseValues): string {
  if (!values.split) return values.lines[0]?.amount ?? "";
  const sum = values.foreign ? linesSum(values.lines, values.foreign.currency) : null;
  return sum ? moneyAmountText(sum.total) : "";
}

function moneyText(values: ExpenseValues, currency: string): string {
  const sum = linesSum(values.lines, currency);
  return sum ? formatMoneyValue(sum.total) : totalText(values);
}

function withLineAmount(values: ExpenseValues, amount: string): ExpenseValues {
  const line = values.lines[0];
  if (!line || values.split) return values;
  return { ...values, lines: [{ ...line, amount }] };
}

function currencyCodes(companyCurrency: string): readonly string[] {
  const rest = CURRENCY_CODES.filter((code) => code !== companyCurrency && code !== "EUR");
  return companyCurrency === "EUR" ? rest : ["EUR", ...rest];
}

function companyLabel(currency: string): string {
  return currency === "GBP"
    ? t("expense.foreign.inPounds")
    : t("expense.foreign.inCurrency", { currency });
}

function domesticName(currency: string): string {
  return currency === "GBP" ? "pounds" : currency;
}

/** Why the bank's rate is missing and, on a form that can change, what to do; "" while it loads. */
function noQuoteText(
  lookup: ForeignPrice["lookup"],
  showsSavedRate: boolean,
  disabled: boolean,
): string {
  const saved = showsSavedRate ? t("expense.foreign.savedRate") : "";
  if (lookup === "NONE" && !saved) return t("expense.foreign.noRate");
  if (lookup === "PENDING" || disabled) return saved;
  const why = lookup === "FAILED" ? "expense.foreign.rateFailed" : "expense.foreign.savedRateGone";
  return `${saved} ${t(why)}`.trim();
}
