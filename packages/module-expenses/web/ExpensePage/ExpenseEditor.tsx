import { useQuery } from "@getbroccoli/web-sdk/data";
import { Button, Skeleton } from "@getbroccoli/web-sdk/ui";
import { type FormEvent, useState } from "react";

import { ExpenseFormDocument } from "../__generated__/graphql";
import { t } from "../i18n";

import { ExpenseFields } from "./ExpenseFields";
import type { ExpenseValues } from "./expenseValues";

type Props = {
  initial: ExpenseValues;
  /** Changes are refused, such as while the expense waits in a claim. */
  locked: boolean;
  saving: boolean;
  /** Why the last save failed, shown under the fields. */
  failure: string | undefined;
  onSave: (values: ExpenseValues) => Promise<void>;
  /** Told whether the fields differ from `initial`, such as to hold Claim back. */
  onDirtyChange?: (dirty: boolean) => void;
};

/** An expense's fields with Save, which shows once something changed. */
export function ExpenseEditor({ initial, locked, saving, failure, onSave, onDirtyChange }: Props) {
  const { data } = useQuery(ExpenseFormDocument, { fetchPolicy: "cache-first" });
  const [values, setValues] = useState(initial);
  const dirty = JSON.stringify(values) !== JSON.stringify(initial);

  if (!data) return <Skeleton className="h-[320px] rounded-xl" />;
  const change = (next: ExpenseValues) => {
    setValues(next);
    onDirtyChange?.(JSON.stringify(next) !== JSON.stringify(initial));
  };
  const submit = (event: FormEvent) => {
    event.preventDefault();
    void onSave(values);
  };

  return (
    <form onSubmit={submit} className="flex flex-col gap-4">
      <ExpenseFields
        values={values}
        onChange={change}
        categories={data.expenseCategories}
        currency={data.expenseCurrency}
        disabled={locked || saving}
        showVat={data.expenseSettings.vatRegistered}
      />
      {locked && <p className="text-sm text-muted-foreground">{t("expense.lockedHint")}</p>}
      {failure && (
        <p role="alert" className="text-sm text-destructive">
          {t("expense.saveFailed", { message: failure })}
        </p>
      )}
      {!locked && dirty && (
        <div className="flex justify-end gap-2">
          <Button type="button" variant="ghost" disabled={saving} onClick={() => change(initial)}>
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
