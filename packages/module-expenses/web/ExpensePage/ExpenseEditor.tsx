import { useQuery } from "@getbroccoli/web-sdk/data";
import { Button, Skeleton } from "@getbroccoli/web-sdk/ui";
import { type FormEvent, useEffect, useState } from "react";

import {
  ExpenseFormDocument,
  type ExpensePartsFragment,
  type ExpenseReceiptField,
  type ExpenseReceiptHighlightField,
} from "../__generated__/graphql";
import type { Money } from "../expenseText";
import { t } from "../i18n";

import { ExpenseFields } from "./ExpenseFields";
import { receiptBoxFieldsHeld } from "./receiptMarks";
import {
  type ExpenseValues,
  type TouchedField,
  valuesAfterSettledSave,
  valuesOnServer,
} from "./expenseValues";

type Props = {
  initial: ExpenseValues;
  /** The saved expense's own currency; without one its amounts are in the company's. */
  currency?: string;
  /** Why the fields can't change, such as while the expense waits in a claim; without one they can. */
  lockedReason?: string;
  saving: boolean;
  /** Why the last save failed, shown under the fields. */
  failure: string | undefined;
  onSave: (values: ExpenseValues) => Promise<void>;
  /** Told whether the fields differ from `initial`, such as to hold Claim back. */
  onDirtyChange?: (dirty: boolean) => void;
  /** Told which receipt boxes still fit the fields, so a corrected value loses its box. */
  onBoxFieldsChange?: (fields: readonly ExpenseReceiptHighlightField[]) => void;
  /** Fields the last reading wrote. Empty on a hand entry. */
  marks?: readonly ExpenseReceiptField[];
  /** The receipt's own total, when a reading stored one. */
  receiptTotal?: Money | null;
  /** The saved expense's warnings: a limit's cut shows here until something changes. */
  warnings?: ExpensePartsFragment["warnings"];
  /** Names the form for buttons outside it, such as a dialog's footer; its own Save then hides. */
  formId?: string;
};

/** An expense's fields with Save, which shows once something changed. A refetch keeps what was typed. */
export function ExpenseEditor({
  initial,
  currency,
  lockedReason,
  saving,
  failure,
  onSave,
  onDirtyChange,
  onBoxFieldsChange,
  marks = [],
  receiptTotal = null,
  warnings = [],
  formId,
}: Props) {
  const { data } = useQuery(ExpenseFormDocument, { fetchPolicy: "cache-first" });
  const [values, setValues] = useState(initial);
  const [touched, setTouched] = useState<ReadonlySet<TouchedField>>(new Set());
  const [baseline, setBaseline] = useState(initial);
  const [pendingSave, setPendingSave] = useState<ExpenseValues | null>(null);
  const [settledSave, setSettledSave] = useState(false);
  const initialKey = JSON.stringify(initial);
  if (settledSave || initialKey !== JSON.stringify(baseline)) {
    const next = settledSave
      ? valuesAfterSettledSave(initial)
      : valuesOnServer(values, touched, baseline, initial, pendingSave);
    if (pendingSave !== null) setPendingSave(null);
    if (settledSave) setSettledSave(false);
    setBaseline(initial);
    setValues(next.values);
    setTouched(next.touched);
  }
  const dirty = JSON.stringify(values) !== initialKey;
  useEffect(() => {
    onDirtyChange?.(dirty);
  }, [dirty, onDirtyChange]);
  const boxFields = receiptBoxFieldsHeld(initial, values, marks).join();
  useEffect(() => {
    onBoxFieldsChange?.(
      boxFields === "" ? [] : (boxFields.split(",") as ExpenseReceiptHighlightField[]),
    );
  }, [boxFields, onBoxFieldsChange]);

  if (!data) return <Skeleton className="h-[320px] rounded-xl" />;
  const change = (next: ExpenseValues) => {
    setTouched((current) => addTouched(current, values, next));
    setValues(next);
    onDirtyChange?.(JSON.stringify(next) !== initialKey);
  };
  const submit = (event: FormEvent) => {
    event.preventDefault();
    setPendingSave(values);
    void onSave(values).then(
      () => setSettledSave(true),
      () => setPendingSave(null),
    );
  };

  return (
    <form id={formId} onSubmit={submit} className="flex flex-col gap-4">
      <ExpenseFields
        values={values}
        baseline={initial}
        marks={marks}
        receiptTotal={receiptTotal}
        limitCut={dirty ? null : limitCutText(warnings)}
        onChange={change}
        categories={data.expenseCategories}
        currency={currency ?? data.expenseCurrency}
        disabled={!!lockedReason || saving}
        showVat={data.expenseSettings.vatRegistered}
      />
      {lockedReason && <p className="text-sm text-muted-foreground">{lockedReason}</p>}
      {failure && (
        <p role="alert" className="text-sm text-destructive">
          {t("expense.saveFailed", { message: failure })}
        </p>
      )}
      {!lockedReason && dirty && !formId && (
        <div className="flex justify-end gap-2">
          <Button
            type="button"
            variant="ghost"
            disabled={saving}
            onClick={() => {
              setTouched(new Set());
              setValues(initial);
              onDirtyChange?.(false);
            }}
          >
            {t("settings.expenses.cancel")}
          </Button>
          <Button type="submit" disabled={saving}>
            {t("expense.save")}
          </Button>
        </div>
      )}
    </form>
  );
}

function limitCutText(warnings: ExpensePartsFragment["warnings"]): string | null {
  return warnings.find(({ code }) => code === "CUT_TO_LIMIT")?.text ?? null;
}

function addTouched(
  current: ReadonlySet<TouchedField>,
  prev: ExpenseValues,
  next: ExpenseValues,
): ReadonlySet<TouchedField> {
  const added = touchedFields(prev, next).filter((field) => !current.has(field));
  if (added.length === 0) return current;
  return new Set([...current, ...added]);
}

function touchedFields(prev: ExpenseValues, next: ExpenseValues): TouchedField[] {
  const fields: TouchedField[] = [];
  if (prev.merchant !== next.merchant) fields.push("merchant");
  if (prev.spendDate !== next.spendDate) fields.push("spendDate");
  if (prev.description !== next.description) fields.push("description");
  if (prev.people !== next.people) fields.push("people");
  if (prev.split !== next.split || JSON.stringify(prev.lines) !== JSON.stringify(next.lines)) {
    fields.push("lines");
  }
  if (JSON.stringify(prev.foreign) !== JSON.stringify(next.foreign)) fields.push("foreign");
  return fields;
}
