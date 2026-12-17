import { useQuery } from "@apollo/client/react";
import { usePayloadMutation } from "@getbroccoli/web-sdk/data";
import { CURRENCY_CODES } from "@getbroccoli/web-sdk/format";
import { Button, Label, Skeleton } from "@getbroccoli/web-sdk/ui";
import { useState } from "react";
import { toast } from "sonner";

import { CompanyCurrencyDocument, SetCompanyCurrencyDocument } from "@/__generated__/graphql";
import { forgetRecordTypes } from "@/features/records";
import { t } from "@/i18n";
import { currencyLabelOf } from "@/lib/currencyLabel";

/** The Settings page's Company currency card: the currency new money amounts start in. */
export function CompanyCurrencySettings() {
  const { data, error, refetch } = useQuery(CompanyCurrencyDocument);
  const [picked, setPicked] = useState<string | null>(null);
  const [setCurrency, mutation] = usePayloadMutation(SetCompanyCurrencyDocument, {
    // A delayed save reply may be older than a live read. Read the current currency after success.
    fetchPolicy: "no-cache",
    refetch: [CompanyCurrencyDocument],
    update(cache, { data }) {
      if (data?.company.setCurrency.company) forgetRecordTypes(cache);
    },
  });
  const saved = data?.company.currency ?? null;
  const choice = picked ?? saved ?? "";
  const { loading, payloadError, reset } = mutation;
  const failure =
    payloadError?.message ?? (mutation.error && t("settings.workspace.currency.failed"));

  const submit = async () => {
    if (!picked || picked === saved) return;
    try {
      await setCurrency({ variables: { currency: picked } });
      setPicked(null);
      toast(t("settings.workspace.currency.saved"));
    } catch {
      // The mutation hook provides the error shown below.
    }
  };

  return (
    <section
      aria-labelledby="company-currency-title"
      className="flex flex-col gap-3 rounded-xl border p-4"
    >
      <h3 id="company-currency-title" className="text-sm font-semibold">
        {t("settings.workspace.currency.title")}
      </h3>
      <p className="text-sm text-muted-foreground">
        {t("settings.workspace.currency.description")}
      </p>
      {data ? (
        <>
          <div className="flex flex-wrap items-center gap-3">
            <Label htmlFor="company-currency" className="sr-only">
              {t("settings.workspace.currency.label")}
            </Label>
            <select
              id="company-currency"
              value={choice}
              disabled={loading}
              onChange={(event) => {
                const currency = event.target.value;
                setPicked(currency === saved ? null : currency);
                reset();
              }}
              className="h-9 w-full rounded-lg border border-input bg-background px-2 text-sm focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none disabled:opacity-50 sm:w-auto"
            >
              {CURRENCY_CODES.map((code) => (
                <option key={code} value={code}>
                  {currencyLabelOf(code)}
                </option>
              ))}
            </select>
            <Button
              type="button"
              disabled={!picked || picked === saved || loading}
              onClick={() => void submit()}
            >
              {t("settings.workspace.currency.save")}
            </Button>
          </div>
          {failure && <p className="text-sm text-destructive">{failure}</p>}
        </>
      ) : error ? (
        <div role="alert" className="flex flex-col items-start gap-3">
          <p className="text-sm text-destructive">{t("settings.workspace.currency.loadFailed")}</p>
          <Button type="button" variant="outline" onClick={() => void refetch()}>
            {t("settings.workspace.currency.retry")}
          </Button>
        </div>
      ) : (
        <Skeleton className="h-9 w-64 rounded-lg" />
      )}
    </section>
  );
}
