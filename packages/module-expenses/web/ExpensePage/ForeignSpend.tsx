import { useQuery } from "@getbroccoli/web-sdk/data";
import { CURRENCY_CODES, formatMoneyValue } from "@getbroccoli/web-sdk/format";
import { Button, Input } from "@getbroccoli/web-sdk/ui";
import { Info } from "@phosphor-icons/react";
import type { ReactNode } from "react";

import {
  type ExpenseForeignSource,
  type ExpenseReceiptHighlightField,
  ExpenseExchangeRateDocument,
  ExpenseSettingsDocument,
} from "../__generated__/graphql";
import { dayText } from "../dayText";
import { linesSum } from "../expenseText";
import { companyMinor, impliedCardRate, rateDiffers } from "../foreignMoney";
import { currencyOptionLabel, differencePercentText, shownRate } from "../foreignText";
import { t } from "../i18n";

import { amountText, type ExpenseValues, type ForeignDraft } from "./expenseValues";
import { SELECT_CLASS } from "./fieldStyles";

type Props = {
  values: ExpenseValues;
  onChange: (values: ExpenseValues) => void;
  companyCurrency: string;
  disabled: boolean;
};

/** Currency, the foreign total and what it comes to in the company currency. */
export function ForeignSpend({ values, onChange, companyCurrency, disabled }: Props) {
  const foreign = values.foreign;
  const { data: quote } = useQuery(ExpenseExchangeRateDocument, {
    variables: {
      currency: foreign?.currency ?? "",
      on: values.spendDate,
      into: companyCurrency,
    },
    skip: foreign === null,
    fetchPolicy: "cache-first",
  });
  const { data: settings } = useQuery(ExpenseSettingsDocument, { fetchPolicy: "cache-first" });
  if (!foreign) return null;

  const reference = quote?.expenseExchangeRate ?? null;
  const rateShown = shown(foreign, reference?.rate);
  const computed = companyMinor(amounts(values), foreign.currency, companyCurrency, rateShown);
  const pounds =
    foreign.source === "CARD_STATEMENT"
      ? foreign.charged
      : computed === null
        ? ""
        : amountText({ minor: computed.toString(), currency: companyCurrency });
  const tolerance = settings?.expenseSettings.foreignRateTolerancePercent;
  const warn =
    foreign.source === "CARD_STATEMENT" &&
    reference !== null &&
    tolerance !== undefined &&
    rateDiffers(rateShown, reference.rate, tolerance);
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
            onChange={(event) =>
              apply({ currency: event.target.value, source: "ECB_DAILY", rate: "", charged: "" })
            }
            className={SELECT_CLASS}
          >
            {currencyCodes(companyCurrency).map((code) => (
              <option key={code} value={code}>
                {currencyOptionLabel(code)}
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
        reference={reference}
        loaded={quote !== undefined}
        rateShown={rateShown}
        rateLabel={t("expense.foreign.rate", {
          company: domesticName(companyCurrency),
          foreign: foreign.currency,
        })}
        disabled={disabled}
        onRate={(rate) => apply(rateDraft(foreign, reference?.rate ?? "", rate))}
      />
      {warn && reference && tolerance !== undefined && (
        <p
          role="status"
          className="flex gap-2 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-950"
        >
          <Info aria-hidden className="mt-0.5 shrink-0" />
          <span>
            {t("expense.foreign.differs", {
              rate: shownRate(rateShown),
              percent: differencePercentText(rateShown, reference.rate),
              tolerance: String(tolerance),
            })}
          </span>
        </p>
      )}
    </section>
  );
}

/** Starts a foreign receipt in euros, or dollars when the company is already euros. */
export function startForeign(values: ExpenseValues, companyCurrency: string): ExpenseValues {
  return {
    ...values,
    foreign: {
      currency: companyCurrency === "EUR" ? "USD" : "EUR",
      source: "ECB_DAILY",
      rate: "",
      charged: "",
    },
  };
}

function RateCopy({
  values,
  foreign,
  reference,
  loaded,
  rateShown,
  rateLabel,
  disabled,
  onRate,
}: {
  values: ExpenseValues;
  foreign: ForeignDraft;
  reference: { rate: string; rateDate: string } | null;
  loaded: boolean;
  rateShown: string;
  /** Says which way the rate goes, such as "How many pounds for 1 EUR". */
  rateLabel: string;
  disabled: boolean;
  onRate: (rate: string) => void;
}) {
  if (!reference) {
    if (!loaded) return null;
    return (
      <div className="flex flex-col gap-3">
        <p className="text-xs text-muted-foreground">{t("expense.foreign.noRate")}</p>
        <Field label={rateLabel} id="expense-foreign-rate">
          <Input
            id="expense-foreign-rate"
            inputMode="decimal"
            value={rateShown}
            disabled={disabled}
            onChange={(event) => onRate(event.target.value)}
          />
        </Field>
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
      {t("expense.foreign.ecbAfter", { rateDay: dayText(reference.rateDate) })}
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

function shown(foreign: ForeignDraft, referenceRate: string | undefined): string {
  if (foreign.source === "ECB_DAILY" && referenceRate) return shownRate(referenceRate);
  return foreign.rate;
}

function amounts(values: ExpenseValues): string[] {
  return values.lines.map((line) => line.amount);
}

function totalText(values: ExpenseValues): string {
  if (!values.split) return values.lines[0]?.amount ?? "";
  const sum = values.foreign ? linesSum(values.lines, values.foreign.currency) : null;
  return sum ? amountText(sum.total) : "";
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

function rateDraft(foreign: ForeignDraft, referenceRate: string, rate: string): ForeignDraft {
  return {
    ...foreign,
    rate,
    source: sameShown(rate, referenceRate) ? "ECB_DAILY" : "ENTERED_RATE",
    charged: "",
  };
}

function chargedDraft(
  values: ExpenseValues,
  foreign: ForeignDraft,
  companyCurrency: string,
  referenceRate: string | undefined,
  charged: string,
): ForeignDraft {
  const implied = impliedCardRate(charged, amounts(values), companyCurrency, foreign.currency);
  const rate = implied ? shownRate(implied) : foreign.rate;
  const source: ExpenseForeignSource =
    referenceRate !== undefined && implied !== null && sameShown(rate, referenceRate)
      ? "ECB_DAILY"
      : "CARD_STATEMENT";
  return { ...foreign, charged, rate, source };
}

function sameShown(typed: string, reference: string): boolean {
  if (!/^\d+(\.\d{1,10})?$/.test(typed.trim()) || !/^\d+(\.\d{1,10})?$/.test(reference.trim())) {
    return false;
  }
  return shownRate(typed.trim()) === shownRate(reference.trim());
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
