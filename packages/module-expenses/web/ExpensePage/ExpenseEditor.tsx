import { useQuery } from "@getbroccoli/web-sdk/data";
import { Button, Skeleton } from "@getbroccoli/web-sdk/ui";
import { type FormEvent, useEffect, useState } from "react";

import {
  ExpenseFormDocument,
  type ExpensePartsFragment,
  type ExpenseReceiptHighlightField,
} from "../__generated__/graphql";
import { t } from "../i18n";

import { ExpenseFields } from "./ExpenseFields";
import { receiptBoxFieldsHeld } from "./receiptMarks";
import {
  type ExpenseValues,
  type TouchedField,
  touchedFields,
  valuesAfterSettledSave,
  valuesOnServer,
} from "./expenseValues";
import { claimBlockText, smallItemText } from "./priceText";
import { useForeignPrice } from "./useForeignPrice";

type SavedFacts = Pick<
  ExpensePartsFragment,
  "currency" | "filledFromReceipt" | "receiptTotal" | "warnings" | "unconverted"
>;

type Props = {
  initial: ExpenseValues;
  /** What the server holds about the saved expense; without one amounts are in the company's currency. */
  saved?: SavedFacts;
  /** Why the fields can't change, such as while the expense waits in a claim; without one they can. */
  lockedReason?: string;
  saving: boolean;
  /** Why the last save failed, shown under the fields. */
  failure: string | undefined;
  onSave: (values: ExpenseValues) => Promise<void>;
  /** Told whether the fields differ from `initial`, such as to hold Claim back. */
  onDirtyChange?: (dirty: boolean) => void;
  /** Told whether the fields come to a total to claim, and what stops a claim when something does. */
  onClaimChange?: (priced: boolean, blockText: string | null) => void;
  /** Told which receipt boxes still fit the fields, so a corrected value loses its box. */
  onBoxFieldsChange?: (fields: readonly ExpenseReceiptHighlightField[]) => void;
  /** Names the form for buttons outside it, such as a dialog's footer; its own Save then hides. */
  formId?: string;
};

/** An expense's fields with Save, which shows once there is something to save. A refetch keeps what was typed. */
export function ExpenseEditor({
  initial,
  saved,
  lockedReason,
  saving,
  failure,
  onSave,
  onDirtyChange,
  onClaimChange,
  onBoxFieldsChange,
  formId,
}: Props) {
  const marks = saved?.filledFromReceipt ?? [];
  // Save then shows unchanged too, to take the exchange rate the expense waits for.
  const waiting = !!saved?.unconverted;
  const { data } = useQuery(ExpenseFormDocument, { fetchPolicy: "cache-first" });
  const [values, setValues] = useState(initial);
  const [touched, setTouched] = useState<ReadonlySet<TouchedField>>(new Set());
  const [baseline, setBaseline] = useState(initial);
  const [pendingSave, setPendingSave] = useState<ExpenseValues | null>(null);
  const [settledSave, setSettledSave] = useState(false);
  const [smallItemSent, setSmallItemSent] = useState<string | null>(null);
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
  const companyCurrency = saved?.currency ?? data?.expenseCurrency ?? "";
  const price = useForeignPrice(values, initial, companyCurrency);
  const blockText = claimBlockText(values, price, companyCurrency, waiting);
  useEffect(() => {
    onClaimChange?.(price.priced, blockText);
  }, [price.priced, blockText, onClaimChange]);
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
    setSmallItemSent(
      price.gap === "SMALL_ITEM" ? smallItemText(values, price.rateShown, companyCurrency) : null,
    );
    void onSave(values).then(
      () => setSettledSave(true),
      () => setPendingSave(null),
    );
  };

  // The API refuses an item that rounds to nothing as it does an amount that isn't above 0.
  const failureShown = failure === t("expense.linesInvalid") ? (smallItemSent ?? failure) : failure;

  return (
    <form id={formId} onSubmit={submit} className="flex flex-col gap-4">
      <ExpenseFields
        values={values}
        baseline={initial}
        marks={marks}
        receiptTotal={saved?.receiptTotal ?? null}
        limitCut={dirty ? null : limitCutText(saved?.warnings ?? [])}
        onChange={change}
        price={price}
        categories={data.expenseCategories}
        currency={companyCurrency}
        disabled={!!lockedReason || saving}
        showVat={data.expenseSettings.vatRegistered}
        waiting={waiting}
      />
      {lockedReason && <p className="text-sm text-muted-foreground">{lockedReason}</p>}
      {failureShown && (
        <p role="alert" className="text-sm text-destructive">
          {t("expense.saveFailed", { message: failureShown })}
        </p>
      )}
      {!lockedReason && (dirty || waiting) && !formId && (
        <div className="flex justify-end gap-2">
          {dirty && (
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
          )}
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
