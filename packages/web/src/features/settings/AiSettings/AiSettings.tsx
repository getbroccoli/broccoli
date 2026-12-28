import { useQuery } from "@apollo/client/react";
import { toast } from "sonner";
import { usePayloadMutation } from "@getbroccoli/web-sdk/data";
import { Button, Label, Notice, Skeleton, Switch } from "@getbroccoli/web-sdk/ui";

import {
  AiSettingsDocument,
  type AiSource,
  SetReceiptReadingDocument,
} from "@/__generated__/graphql";
import { useClearCacheForAccess } from "@/apollo";
import { t } from "@/i18n";

/** The Settings page's AI section: whether receipts may be sent to Broccoli's receipt service. */
export function AiSettings() {
  const clearCacheForAccess = useClearCacheForAccess();
  const { data: current, previousData, error, refetch } = useQuery(AiSettingsDocument);
  // A save clears the cache; the switch stays in place, and keeps the focus, until the new answer.
  const data = current ?? previousData;
  const [save, { loading: saving, error: saveError, payloadError }] =
    usePayloadMutation(SetReceiptReadingDocument);
  const ai = data?.setup.ai;
  const allowed = ai?.receiptReading.allowed ?? false;
  const available = ai?.receiptReading.available ?? false;
  const detailId = available ? "receipt-reading-detail" : "receipt-reading-unavailable";
  const saveFailed = Boolean(saveError || payloadError);

  const toggle = async (next: boolean) => {
    try {
      await save({ variables: { input: { allowed: next } } });
      toast.success(t("settings.ai.saved"));
      // Modules' screens keep what they read under the old answer.
      await clearCacheForAccess();
    } catch {
      // `usePayloadMutation` keeps the failure for display.
    }
  };

  return (
    <section className="flex max-w-2xl flex-col gap-4">
      <p className="text-sm text-muted-foreground">{t("settings.ai.description")}</p>
      {data ? (
        <div className="flex flex-col gap-3">
          {!available && (
            <Notice id={detailId} className="mb-1">
              {t(unavailableReason(ai?.source))}
            </Notice>
          )}
          <div className="flex items-start justify-between gap-6">
            <div className="flex max-w-[52ch] flex-col gap-1">
              <Label htmlFor="receipt-reading-toggle">{t("settings.ai.receiptReading")}</Label>
              {available && (
                <p id={detailId} className="text-sm text-muted-foreground">
                  {t("settings.ai.receiptReadingDetail")}
                </p>
              )}
            </div>
            <div className="flex shrink-0 items-center gap-2">
              <span className="text-sm text-muted-foreground">
                {t(switchText({ available, allowed }))}
              </span>
              <Switch
                id="receipt-reading-toggle"
                checked={available && allowed}
                disabled={!available || saving}
                aria-describedby={detailId}
                onCheckedChange={(next) => void toggle(next)}
              />
            </div>
          </div>
          {saveFailed && (
            <p role="alert" className="text-sm text-destructive">
              {t("settings.ai.saveFailed")}
            </p>
          )}
        </div>
      ) : error ? (
        <div role="alert" className="flex flex-col items-start gap-3">
          <p className="text-sm text-destructive">{t("settings.ai.loadFailed")}</p>
          <Button type="button" variant="outline" onClick={() => void refetch()}>
            {t("settings.ai.retry")}
          </Button>
        </div>
      ) : (
        <Skeleton className="h-[120px] rounded-xl" />
      )}
    </section>
  );
}

function switchText({ available, allowed }: { available: boolean; allowed: boolean }) {
  if (!available) return "settings.ai.notAvailable";
  return allowed ? "settings.ai.on" : "settings.ai.off";
}

/** Only Broccoli AI reads receipts, so a workspace on another source is told so. */
function unavailableReason(source: AiSource | null | undefined) {
  if (source === "OPENROUTER") return "settings.ai.unavailableOpenRouter";
  if (source === "EXTERNAL_AGENT") return "settings.ai.unavailableAgent";
  return "settings.ai.unavailable";
}
