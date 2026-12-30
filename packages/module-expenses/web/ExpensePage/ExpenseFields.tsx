import { formatMoneyValue } from "@getbroccoli/web-sdk/format";
import { companyToday } from "@getbroccoli/web-sdk/terms";
import { Button, DatePicker, Input, Notice } from "@getbroccoli/web-sdk/ui";
import { CheckCircle } from "@phosphor-icons/react";

import type {
  ExpenseCategoryPartsFragment,
  ExpensePartsFragment,
  ExpenseReceiptField,
} from "../__generated__/graphql";
import type { Money } from "../expenseText";
import { useFieldProblem } from "../fieldProblem";
import { t } from "../i18n";
import { LimitNotice } from "../LimitNotice";

import { CategorySelect } from "./CategorySelect";
import { type ExpenseValues, type LineValues, NEW_LINE, withoutSplit } from "./expenseValues";
import { Mark } from "./ReceiptMark";
import { lineBoxNames } from "./receiptBoxes";
import { NO_MARKS, receiptNotes } from "./receiptMarks";
import { ForeignButton } from "./ForeignButton";
import { ForeignSpend } from "./ForeignSpend";
import { LinesEditor } from "./LinesEditor";
import { PeopleRow } from "./PeopleRow";
import { Row } from "./Row";
import { SplitButton } from "./SplitButton";
import { TotalRow } from "./TotalRow";
import { VatRateSelect } from "./VatRateSelect";

type Props = {
  values: ExpenseValues;
  /** The expense as stored. */
  baseline: ExpenseValues;
  marks: readonly ExpenseReceiptField[];
  receiptTotal: Money | null;
  onChange: (values: ExpenseValues) => void;
  categories: readonly ExpenseCategoryPartsFragment[];
  currency: string;
  /** Whether the expense can't change any more, so nothing asks for a change. */
  locked: boolean;
  saving?: boolean;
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
  locked,
  saving = false,
  showVat = true,
  limitCut = null,
}: Props) {
  const disabled = locked || saving;
  const line = values.lines[0] ?? NEW_LINE;
  const moneyCurrency = values.foreign?.currency ?? currency;
  const set = (change: Partial<ExpenseValues>) => onChange({ ...values, ...change });
  const setLine = (change: Partial<LineValues>) => set({ lines: [{ ...line, ...change }] });
  const notes = {
    ...receiptNotes(values, baseline, marks, receiptTotal, moneyCurrency),
    ...(locked && NO_MARKS),
  };
  const mismatch = notes.mismatch && <MismatchNotice text={notes.mismatch} locked={locked} />;
  const foreign = values.foreign && (
    <>
      <ForeignSpend
        values={values}
        onChange={onChange}
        companyCurrency={currency}
        disabled={disabled}
      />
      <Mark text={notes.currency} />
    </>
  );
  const problemOf = useFieldProblem();
  const [merchant, spendDate] = [problemOf("merchant"), problemOf("spendDate")];
  const category = problemOf("lines.0.category");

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
          {...merchant.input}
        />
        {merchant.note}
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
            {...spendDate.input}
          />
        </div>
        {spendDate.note}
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
              {...category.input}
            />
            {category.note}
            <Mark text={notes.category} />
          </Row>
          {foreign ? (
            <>
              {foreign}
              <Mark text={notes.total} />
              {mismatch}
              {!disabled && (
                <SplitButton onClick={() => set({ split: true, lines: [line, NEW_LINE] })} />
              )}
            </>
          ) : (
            <TotalRow
              values={values}
              line={line}
              onChange={onChange}
              categories={categories}
              currency={currency}
              disabled={disabled}
              fromReceipt={notes.total}
              mismatch={mismatch}
            />
          )}
          {showVat && (
            <VatRow
              rate={line.vatRate}
              vat={notes.sum?.vat}
              fromReceipt={notes.vat}
              disabled={disabled}
              onRate={(vatRate) => setLine({ vatRate })}
            />
          )}
        </>
      )}
      <PeopleRow values={values} categories={categories} disabled={disabled} onChange={onChange} />
      {limitCut && <LimitNotice text={limitCut} />}
      <Row id="expense-description" label={t("expense.description")}>
        <textarea
          id="expense-description"
          rows={2}
          maxLength={200}
          value={values.description}
          onChange={(event) => set({ description: event.target.value })}
          disabled={disabled}
          className="min-h-16 w-full rounded-lg border border-input bg-background px-3 py-2 text-sm focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none disabled:opacity-50"
        />
        <Mark text={notes.description} />
      </Row>
      {values.split && (
        <section aria-labelledby="expense-lines" className="flex flex-col gap-2">
          {foreign}
          {mismatch}
          <div className="flex items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-2">
              <h2 id="expense-lines" className="text-[15px] font-semibold">
                {t("expense.lines")}
              </h2>
              <Mark text={notes.total} />
            </div>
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
            boxNames={lineBoxNames(baseline, values)}
            onChange={(lines) => set({ lines })}
            categories={categories}
            disabled={disabled}
            sum={notes.sum}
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

/** What a category limit leaves of a saved expense, from its warnings. */
export function limitCutText(warnings: ExpensePartsFragment["warnings"]): string | null {
  return warnings.find(({ code }) => code === "CUT_TO_LIMIT")?.text ?? null;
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

/** The warning that the receipt has another total, with what to do about it while the expense can change. */
function MismatchNotice({ text, locked }: { text: string; locked: boolean }) {
  return (
    <Notice>
      {text} {!locked && t("expense.receiptMismatchHint")}
    </Notice>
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
