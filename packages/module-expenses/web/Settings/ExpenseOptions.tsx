import { moneyAmountText } from "@getbroccoli/web-sdk/format";
import { usePayloadMutation, useQuery } from "@getbroccoli/web-sdk/data";
import { Button, Input, Label, Skeleton, Switch } from "@getbroccoli/web-sdk/ui";
import { type FormEvent, type ReactNode, useState } from "react";
import { toast } from "sonner";

import {
  ExpenseFormDocument,
  ExpenseSettingsDocument,
  UpdateExpenseSettingsDocument,
} from "../__generated__/graphql";
import { failureText } from "../failureText";
import { t } from "../i18n";

/** VAT, the receipt threshold and how old a spend may be. */
export function ExpenseOptions() {
  const { data, loading, error } = useQuery(ExpenseSettingsDocument);
  const settings = data?.expenseSettings;
  if (settings) {
    // The foreign tolerance shares this query. Remount only when the fields this form owns change.
    const formKey = JSON.stringify([
      settings.vatRegistered,
      settings.maxSpendAgeDays,
      settings.receiptRequiredAbove.minor,
    ]);
    return <OptionsForm key={formKey} settings={settings} />;
  }
  if (loading) return <Skeleton className="h-64 rounded-xl" />;
  return (
    <p role="alert" className="text-sm text-destructive">
      {error ? t("settings.expenses.options.loadFailed") : null}
    </p>
  );
}

type Settings = {
  vatRegistered: boolean;
  maxSpendAgeDays: number;
  receiptRequiredAbove: { minor: string; currency: string };
};

function OptionsForm({ settings }: { settings: Settings }) {
  const [vatRegistered, setVatRegistered] = useState(settings.vatRegistered);
  const [receipt, setReceipt] = useState(moneyAmountText(settings.receiptRequiredAbove));
  const [age, setAge] = useState(String(settings.maxSpendAgeDays));
  const [update, updated] = usePayloadMutation(UpdateExpenseSettingsDocument, {
    refetch: [ExpenseSettingsDocument, ExpenseFormDocument],
  });
  const failure = failureText(updated);
  const ageDays = Number(age);

  const save = async (event: FormEvent) => {
    event.preventDefault();
    try {
      await update({
        variables: {
          input: {
            vatRegistered,
            receiptRequiredAbove: receipt.trim(),
            maxSpendAgeDays: ageDays,
          },
        },
      });
      toast(t("settings.expenses.checks.saved"));
    } catch {
      // The form shows the failure.
    }
  };

  return (
    <form onSubmit={(event) => void save(event)} className="flex max-w-sm flex-col gap-4">
      <div className="flex items-center justify-between gap-3">
        <div className="flex flex-col gap-1">
          <Label htmlFor="expense-vat-registered">{t("settings.expenses.options.vat")}</Label>
          <p className="text-xs text-muted-foreground">{t("settings.expenses.options.vatHint")}</p>
        </div>
        <Switch
          id="expense-vat-registered"
          checked={vatRegistered}
          disabled={updated.loading}
          onCheckedChange={setVatRegistered}
        />
      </div>
      <Field
        id="expense-receipt-above"
        label={t("settings.expenses.options.receipt")}
        hint={t("settings.expenses.options.receiptHint")}
      >
        <Input
          id="expense-receipt-above"
          inputMode="decimal"
          required
          value={receipt}
          disabled={updated.loading}
          aria-describedby="expense-receipt-above-hint"
          onChange={(event) => setReceipt(event.target.value)}
        />
      </Field>
      <Field
        id="expense-max-age"
        label={t("settings.expenses.options.age")}
        hint={t("settings.expenses.options.ageHint")}
      >
        <div className="flex items-center gap-2">
          <Input
            id="expense-max-age"
            inputMode="numeric"
            required
            pattern="[0-9]{1,4}"
            title={t("settings.expenses.options.ageInvalid")}
            value={age}
            disabled={updated.loading}
            aria-describedby="expense-max-age-hint"
            onChange={(event) => setAge(event.target.value)}
            className="max-w-32"
          />
          <span className="text-sm text-muted-foreground">
            {t("settings.expenses.options.days")}
          </span>
        </div>
      </Field>
      {failure && (
        <p role="alert" className="text-sm text-destructive">
          {t("settings.expenses.checks.saveFailed", { message: failure })}
        </p>
      )}
      <div className="flex gap-2">
        <Button
          type="button"
          variant="outline"
          size="sm"
          disabled={updated.loading}
          onClick={() => {
            setVatRegistered(settings.vatRegistered);
            setReceipt(moneyAmountText(settings.receiptRequiredAbove));
            setAge(String(settings.maxSpendAgeDays));
          }}
        >
          {t("settings.expenses.cancel")}
        </Button>
        <Button type="submit" size="sm" disabled={updated.loading}>
          {t("settings.expenses.save")}
        </Button>
      </div>
    </form>
  );
}

function Field({
  id,
  label,
  hint,
  children,
}: {
  id: string;
  label: string;
  hint: string;
  children: ReactNode;
}) {
  return (
    <div className="flex flex-col gap-2">
      <Label htmlFor={id}>{label}</Label>
      {children}
      <p id={`${id}-hint`} className="text-xs text-muted-foreground">
        {hint}
      </p>
    </div>
  );
}
