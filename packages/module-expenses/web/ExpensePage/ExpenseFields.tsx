import { formatMoneyValue } from "@getbroccoli/web-sdk/format";
import { companyToday } from "@getbroccoli/web-sdk/terms";
import { Button, DatePicker, Input, Label } from "@getbroccoli/web-sdk/ui";
import { CheckCircle } from "@phosphor-icons/react";
import type { ReactNode } from "react";

import type {
  ExpenseCategoryPartsFragment,
  ExpenseReceiptField,
  ExpenseReceiptHighlightField,
} from "../__generated__/graphql";
import { linesSum, type Money } from "../expenseText";
import { t } from "../i18n";
import { LimitNotice } from "../LimitNotice";

import { CategorySelect } from "./CategorySelect";
import { type ExpenseValues, type LineValues, NEW_LINE, withoutSplit } from "./expenseValues";
import { Mark, Note } from "./ReceiptMark";
import { receiptNotes } from "./receiptMarks";
import { ForeignButton } from "./ForeignButton";
import { ForeignSpend } from "./ForeignSpend";
import { LinesEditor } from "./LinesEditor";
import { VatRateSelect } from "./VatRateSelect";

type Props = {
  values: ExpenseValues;
  /** The expense as stored. A line edit hides the total, VAT and category marks together. */
  baseline: ExpenseValues;
  marks: readonly ExpenseReceiptField[];
  receiptTotal: Money | null;
  onChange: (values: ExpenseValues) => void;
  categories: readonly ExpenseCategoryPartsFragment[];
  currency: string;
  disabled: boolean;
  /** Off when the company is not VAT registered. */
  showVat?: boolean;
  /** What a category limit leaves of the saved expense. */
  limitCut?: string | null;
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
  limitCut = null,
}: Props) {
  const line = values.lines[0] ?? NEW_LINE;
  const moneyCurrency = values.foreign?.currency ?? currency;
  const set = (change: Partial<ExpenseValues>) => onChange({ ...values, ...change });
  const setLine = (change: Partial<LineValues>) => set({ lines: [{ ...line, ...change }] });
  const vat = linesSum([line], moneyCurrency)?.vat;
  const notes = receiptNotes(values, baseline, marks, receiptTotal, moneyCurrency);

  return (
    <div className="flex flex-col gap-4">
      {notes.any && <FilledNote />}
      <Row id="expense-merchant" label={t("expense.merchant")} field="MERCHANT">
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
      <Row id="expense-date" label={t("expense.date")} field="DATE">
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
              <Note text={notes.mismatch} />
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
            <Row id="expense-total" label={t("expense.total")} field="TOTAL">
              <Input
                id="expense-total"
                inputMode="decimal"
                required
                value={line.amount}
                onChange={(event) => setLine({ amount: event.target.value })}
                disabled={disabled}
              />
              <Mark text={notes.total} />
              <Note text={paysUpToLimit(line, categories) ? t("expense.totalHint") : null} />
              <Note text={notes.mismatch} />
              {!disabled && (
                <LineActions values={values} currency={currency} onChange={onChange} line={line} />
              )}
            </Row>
          )}
          {showVat && (
            <VatRow
              rate={line.vatRate}
              vat={vat}
              fromReceipt={notes.vat}
              disabled={disabled}
              onRate={(vatRate) => setLine({ vatRate })}
            />
          )}
        </>
      )}
      {limitCut && <LimitNotice text={limitCut} />}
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
          <Note text={notes.mismatch} />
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
          <div data-receipt-field="TOTAL">
            <LinesEditor
              lines={values.lines}
              onChange={(lines) => set({ lines })}
              categories={categories}
              currency={moneyCurrency}
              disabled={disabled}
              showVat={showVat}
            />
          </div>
          {!disabled && !values.foreign && (
            <ForeignButton values={values} currency={currency} onChange={onChange} />
          )}
        </section>
      )}
    </div>
  );
}

function paysUpToLimit(
  line: LineValues,
  categories: readonly ExpenseCategoryPartsFragment[],
): boolean {
  const category = categories.find(({ id }) => id === line.categoryId);
  return category?.limit?.action === "PAY_UP_TO_LIMIT";
}

function VatRow({
  rate,
  vat,
  fromReceipt,
  disabled,
  onRate,
}: {
  rate: LineValues["vatRate"];
  vat: Money | undefined;
  fromReceipt: boolean;
  disabled: boolean;
  onRate: (vatRate: LineValues["vatRate"]) => void;
}) {
  return (
    <Row id="expense-vat" label={t("expense.vat")} field="VAT">
      <VatRateSelect id="expense-vat" value={rate} onChange={onRate} disabled={disabled} />
      <Mark text={fromReceipt ? t("expense.fromReceiptVat") : null} />
      {vat && <p className="text-xs text-muted-foreground tabular-nums">{formatMoneyValue(vat)}</p>}
    </Row>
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

/**
 * A field's label beside its value on wide screens, above it on a phone. `field` names its box on
 * the receipt, so focusing the field can show where it was read.
 */
function Row({
  id,
  label,
  field,
  children,
}: {
  id: string;
  label: string;
  field?: ExpenseReceiptHighlightField;
  children: ReactNode;
}) {
  return (
    <div data-receipt-field={field} className="grid gap-1.5 sm:grid-cols-[9rem_1fr] sm:items-start">
      <Label htmlFor={id} className="text-muted-foreground sm:pt-2">
        {label}
      </Label>
      <div className="flex min-w-0 flex-col gap-1.5">{children}</div>
    </div>
  );
}

/** The green note saying receipt values are in the fields. */
function FilledNote() {
  return (
    <p
      role="status"
      className="flex gap-2 rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-2 text-sm text-emerald-950"
    >
      <CheckCircle aria-hidden weight="fill" className="mt-0.5 size-4 shrink-0 text-emerald-700" />
      {t("expense.filledFromReceipt")}
    </p>
  );
}
