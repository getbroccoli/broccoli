import { formatMoneyValue } from "@getbroccoli/web-sdk/format";
import { companyToday } from "@getbroccoli/web-sdk/terms";
import { Button, DatePicker, Input, Label } from "@getbroccoli/web-sdk/ui";
import type { ReactNode } from "react";

import type { ExpenseCategoryPartsFragment, ExpenseReceiptField } from "../__generated__/graphql";
import { linesSum, receiptMismatchText, type Money } from "../expenseText";
import { t } from "../i18n";

import { CategorySelect } from "./CategorySelect";
import { type ExpenseValues, type LineValues, NEW_LINE, withoutSplit } from "./expenseValues";
import { ForeignSpend, startForeign } from "./ForeignSpend";
import { LinesEditor } from "./LinesEditor";
import { VatRateSelect } from "./VatRateSelect";

type Props = {
  values: ExpenseValues;
  /** The expense as stored, so a mark hides once that field is edited. */
  baseline: ExpenseValues;
  marks: readonly ExpenseReceiptField[];
  receiptTotal: Money | null;
  onChange: (values: ExpenseValues) => void;
  categories: readonly ExpenseCategoryPartsFragment[];
  currency: string;
  disabled: boolean;
  /** Off when the company is not VAT registered. */
  showVat?: boolean;
};

/** An expense's fields, label beside value: one line as Category, Total and VAT, or its lines once split. */
export function ExpenseFields({
  values,
  baseline,
  marks,
  receiptTotal,
  onChange,
  categories,
  currency,
  disabled,
  showVat = true,
}: Props) {
  const line = values.lines[0] ?? NEW_LINE;
  const moneyCurrency = values.foreign?.currency ?? currency;
  const set = (change: Partial<ExpenseValues>) => onChange({ ...values, ...change });
  const setLine = (change: Partial<LineValues>) => set({ lines: [{ ...line, ...change }] });
  const vat = linesSum([line], moneyCurrency)?.vat;
  const notes = receiptNotes(values, baseline, marks, receiptTotal, moneyCurrency);

  return (
    <div className="flex flex-col gap-4">
      <Row id="expense-merchant" label={t("expense.merchant")}>
        <Input
          id="expense-merchant"
          required
          maxLength={200}
          value={values.merchant}
          onChange={(event) => set({ merchant: event.target.value })}
          disabled={disabled}
        />
        <Mark text={notes.merchant} />
      </Row>
      <Row id="expense-date" label={t("expense.date")}>
        {/* A row, so the picker's flex-1 widens it instead of squashing its height. */}
        <div className="flex">
          <DatePicker
            id="expense-date"
            aria-label={t("expense.date")}
            value={values.spendDate}
            placeholder={t("expense.pickDate")}
            toDate={companyToday()}
            onChange={(spendDate) => set({ spendDate })}
            disabled={disabled}
          />
        </div>
        <Mark text={notes.date} />
      </Row>
      {!values.split && (
        <>
          <Row id="expense-category" label={t("expense.category")}>
            <CategorySelect
              id="expense-category"
              value={line.categoryId}
              onChange={(categoryId) => setLine({ categoryId })}
              categories={categories}
              disabled={disabled}
            />
            <Mark text={notes.category} />
          </Row>
          {values.foreign ? (
            <>
              <ForeignSpend
                values={values}
                onChange={onChange}
                companyCurrency={currency}
                disabled={disabled}
              />
              <Mark text={notes.currency} />
              <Mark text={notes.total} />
              <Mark text={notes.mismatch} />
              {!disabled && (
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  className="w-fit"
                  onClick={() => set({ split: true, lines: [line, NEW_LINE] })}
                >
                  {t("expense.split")}
                </Button>
              )}
            </>
          ) : (
            <Row id="expense-total" label={t("expense.total")}>
              <Input
                id="expense-total"
                inputMode="decimal"
                required
                value={line.amount}
                onChange={(event) => setLine({ amount: event.target.value })}
                disabled={disabled}
              />
              <Mark text={notes.total} />
              <Mark text={notes.mismatch} />
              {!disabled && (
                <LineActions values={values} currency={currency} onChange={onChange} line={line} />
              )}
            </Row>
          )}
          {showVat && (
            <Row id="expense-vat" label={t("expense.vat")}>
              <VatRateSelect
                id="expense-vat"
                value={line.vatRate}
                onChange={(vatRate) => setLine({ vatRate })}
                disabled={disabled}
              />
              {notes.vat && (
                <p className="text-xs text-muted-foreground">{t("expense.fromReceiptVat")}</p>
              )}
              {vat && (
                <p className="text-xs text-muted-foreground tabular-nums">
                  {formatMoneyValue(vat)}
                </p>
              )}
            </Row>
          )}
        </>
      )}
      <Row id="expense-description" label={t("expense.description")}>
        <textarea
          id="expense-description"
          rows={2}
          maxLength={2000}
          value={values.description}
          onChange={(event) => set({ description: event.target.value })}
          disabled={disabled}
          className="min-h-16 w-full rounded-lg border border-input bg-background px-3 py-2 text-sm focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none disabled:opacity-50"
        />
      </Row>
      {values.split && (
        <section aria-labelledby="expense-lines" className="flex flex-col gap-2">
          {values.foreign && (
            <ForeignSpend
              values={values}
              onChange={onChange}
              companyCurrency={currency}
              disabled={disabled}
            />
          )}
          {values.foreign && <Mark text={notes.currency} />}
          <Mark text={notes.total} />
          <Mark text={notes.mismatch} />
          <div className="flex items-center justify-between">
            <h2 id="expense-lines" className="text-[15px] font-semibold">
              {t("expense.lines")}
            </h2>
            {!disabled && (
              <Button
                type="button"
                variant="ghost"
                size="sm"
                onClick={() => onChange(withoutSplit(values, moneyCurrency))}
              >
                {t("expense.undoSplit")}
              </Button>
            )}
          </div>
          <LinesEditor
            lines={values.lines}
            onChange={(lines) => set({ lines })}
            categories={categories}
            currency={moneyCurrency}
            disabled={disabled}
            showVat={showVat}
          />
          {!disabled && !values.foreign && (
            <ForeignButton values={values} currency={currency} onChange={onChange} />
          )}
        </section>
      )}
    </div>
  );
}

function LineActions({
  values,
  currency,
  onChange,
  line,
}: {
  values: ExpenseValues;
  currency: string;
  onChange: (values: ExpenseValues) => void;
  line: LineValues;
}) {
  return (
    <div className="flex flex-wrap gap-2">
      <Button
        type="button"
        variant="outline"
        size="sm"
        className="w-fit"
        onClick={() => onChange({ ...values, split: true, lines: [line, NEW_LINE] })}
      >
        {t("expense.split")}
      </Button>
      <ForeignButton values={values} currency={currency} onChange={onChange} />
    </div>
  );
}

function ForeignButton({
  values,
  currency,
  onChange,
}: {
  values: ExpenseValues;
  currency: string;
  onChange: (values: ExpenseValues) => void;
}) {
  return (
    <Button
      type="button"
      variant="outline"
      size="sm"
      className="w-fit"
      onClick={() => onChange(startForeign(values, currency))}
    >
      {t("expense.foreign.start")}
    </Button>
  );
}

function receiptNotes(
  values: ExpenseValues,
  baseline: ExpenseValues,
  marks: readonly ExpenseReceiptField[],
  receiptTotal: Money | null,
  currency: string,
) {
  const fromReceipt = (field: ExpenseReceiptField, same: boolean) =>
    same && marks.includes(field) ? t("expense.fromReceipt") : null;
  const live = linesSum(values.lines, currency)?.total ?? null;
  return {
    merchant: fromReceipt("MERCHANT", values.merchant === baseline.merchant),
    date: fromReceipt("SPEND_DATE", values.spendDate === baseline.spendDate),
    total: fromReceipt("TOTAL", amountsMatch(values, baseline)),
    category: values.split ? null : fromReceipt("CATEGORY", categoriesMatch(values, baseline)),
    vat: !values.split && vatMatch(values, baseline) && marks.includes("VAT"),
    currency: fromReceipt(
      "CURRENCY",
      JSON.stringify(values.foreign) === JSON.stringify(baseline.foreign),
    ),
    mismatch: receiptMismatchText(receiptTotal, live),
  };
}

function amountsMatch(values: ExpenseValues, baseline: ExpenseValues): boolean {
  return values.lines.every((line, index) => {
    const before = baseline.lines[index];
    return before ? line.amount === before.amount : line.amount.trim() === "";
  });
}

function categoriesMatch(values: ExpenseValues, baseline: ExpenseValues): boolean {
  return values.lines.every(
    (line, index) => line.categoryId === (baseline.lines[index]?.categoryId ?? ""),
  );
}

function vatMatch(values: ExpenseValues, baseline: ExpenseValues): boolean {
  return values.lines.every((line, index) => line.vatRate === baseline.lines[index]?.vatRate);
}

function Mark({ text }: { text: string | null }) {
  if (!text) return null;
  return <p className="text-xs text-muted-foreground">{text}</p>;
}

/** A field's label beside its value on wide screens, above it on a phone. */
function Row({ id, label, children }: { id: string; label: string; children: ReactNode }) {
  return (
    <div className="grid gap-1.5 sm:grid-cols-[9rem_1fr] sm:items-start">
      <Label htmlFor={id} className="text-muted-foreground sm:pt-2">
        {label}
      </Label>
      <div className="flex min-w-0 flex-col gap-1.5">{children}</div>
    </div>
  );
}
