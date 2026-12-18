import { usePayloadMutation, useQuery } from "@getbroccoli/web-sdk/data";
import { Button, Input, Skeleton } from "@getbroccoli/web-sdk/ui";
import { type FormEvent, useState } from "react";
import { toast } from "sonner";

import {
  ExpenseSettingsDocument,
  UpdateForeignRateToleranceDocument,
} from "../__generated__/graphql";
import { saveFailureText } from "../expenseText";
import { t } from "../i18n";

/** The foreign-rate tolerance. Other Options rows stay out of this screen. */
export function ForeignTolerance() {
  const { data, loading, error } = useQuery(ExpenseSettingsDocument, {
    fetchPolicy: "cache-first",
  });
  const settings = data?.expenseSettings;
  if (settings) return <ToleranceForm {...settings} />;
  if (loading) return <Skeleton className="h-40 rounded-xl" />;
  return (
    <p role="alert" className="text-sm text-destructive">
      {error ? t("settings.expenses.options.loadFailed") : null}
    </p>
  );
}

function ToleranceForm({
  foreignRateTolerancePercent,
  ratesAvailable,
}: {
  foreignRateTolerancePercent: number;
  ratesAvailable: boolean;
}) {
  const [draft, setDraft] = useState(`${foreignRateTolerancePercent}%`);
  const [invalid, setInvalid] = useState(false);
  const [save, { loading, error, payloadError }] = usePayloadMutation(
    UpdateForeignRateToleranceDocument,
    {
      refetch: [ExpenseSettingsDocument],
    },
  );
  const failure = saveFailureText(payloadError) ?? error?.message;

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    const percent = wholePercent(draft);
    if (percent === null) {
      setInvalid(true);
      return;
    }
    try {
      await save({ variables: { input: { foreignRateTolerancePercent: percent } } });
      setDraft(`${percent}%`);
      setInvalid(false);
      toast(t("settings.expenses.options.saved"));
    } catch {
      // The form shows the failure.
    }
  };

  return (
    <form onSubmit={(event) => void submit(event)} className="flex max-w-sm flex-col gap-3">
      <div className="flex flex-col gap-1.5">
        <label htmlFor="foreign-rate-tolerance" className="text-sm font-medium">
          {t("settings.expenses.options.tolerance")}
        </label>
        <Input
          id="foreign-rate-tolerance"
          inputMode="numeric"
          value={draft}
          disabled={loading}
          onChange={(event) => {
            setDraft(event.target.value);
            setInvalid(false);
          }}
        />
        <p className="text-xs text-muted-foreground">{t("settings.expenses.options.hint")}</p>
      </div>
      {!ratesAvailable && (
        <p className="text-sm text-muted-foreground">{t("settings.expenses.options.notFetched")}</p>
      )}
      {invalid && (
        <p className="text-sm text-destructive">{t("settings.expenses.options.invalid")}</p>
      )}
      {failure && (
        <p role="alert" className="text-sm text-destructive">
          {t("settings.expenses.options.saveFailed", { message: failure })}
        </p>
      )}
      <div className="flex gap-2">
        <Button
          type="button"
          variant="outline"
          size="sm"
          disabled={loading}
          onClick={() => {
            setDraft(`${foreignRateTolerancePercent}%`);
            setInvalid(false);
          }}
        >
          {t("settings.expenses.cancel")}
        </Button>
        <Button type="submit" size="sm" disabled={loading}>
          {t("settings.expenses.save")}
        </Button>
      </div>
    </form>
  );
}

/** A whole percent from 0 to 100, with or without a trailing %. */
function wholePercent(text: string): number | null {
  const match = /^(\d{1,3})%?$/.exec(text.trim());
  if (!match) return null;
  const value = Number(match[1]);
  return value <= 100 ? value : null;
}
