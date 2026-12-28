import { usePayloadMutation, useQuery } from "@getbroccoli/web-sdk/data";
import { Label, Skeleton, Switch } from "@getbroccoli/web-sdk/ui";
import { toast } from "sonner";

import {
  type AiSource,
  ExpenseFormDocument,
  ReceiptReadingSettingDocument,
  SetExpenseReceiptReadingDocument,
} from "../__generated__/graphql";
import { failureText } from "../failureText";
import { t } from "../i18n";

/** The receipt reading switch of Settings › Workspace › AI, shown where expenses are set up. */
export function ReceiptReadingSetting() {
  const { data, loading } = useQuery(ReceiptReadingSettingDocument);
  const [save, saved] = usePayloadMutation(SetExpenseReceiptReadingDocument, {
    refetch: [ExpenseFormDocument],
  });
  const failure = failureText(saved);

  if (!data) {
    return loading ? (
      <Skeleton className="h-24 rounded-xl" />
    ) : (
      <p role="alert" className="text-sm text-destructive">
        {t("settings.expenses.ai.loadFailed")}
      </p>
    );
  }

  const reading = data.setup.ai?.receiptReading;
  const available = reading?.available ?? false;

  const toggle = async (allowed: boolean) => {
    try {
      await save({ variables: { input: { allowed } } });
      toast(t("settings.expenses.ai.saved"));
    } catch {
      // The section shows the failure.
    }
  };

  return (
    <section aria-labelledby="expense-ai" className="flex max-w-sm flex-col gap-3">
      <h2 id="expense-ai" className="text-[15px] font-semibold">
        {t("settings.expenses.ai.title")}
      </h2>
      <div className="flex items-start justify-between gap-3">
        <div className="flex flex-col gap-1">
          <Label htmlFor="expense-receipt-reading">{t("settings.expenses.ai.reading")}</Label>
          <p id="expense-receipt-reading-hint" className="text-xs text-muted-foreground">
            {t(
              available
                ? "settings.expenses.ai.readingHint"
                : unavailableReason(data.setup.ai?.source),
            )}{" "}
            {t("settings.expenses.ai.shared")}
          </p>
        </div>
        <Switch
          id="expense-receipt-reading"
          checked={available && (reading?.allowed ?? false)}
          disabled={!available || saved.loading}
          aria-describedby="expense-receipt-reading-hint"
          onCheckedChange={(allowed) => void toggle(allowed)}
        />
      </div>
      {failure && (
        <p role="alert" className="text-sm text-destructive">
          {t("settings.expenses.ai.saveFailed", { message: failure })}
        </p>
      )}
    </section>
  );
}

/** Only Broccoli AI reads receipts, so a workspace on another source is told so, as in Settings › Workspace › AI. */
function unavailableReason(source: AiSource | null | undefined) {
  if (source === "OPENROUTER") return "settings.expenses.ai.unavailableOpenRouter";
  if (source === "EXTERNAL_AGENT") return "settings.expenses.ai.unavailableAgent";
  return "settings.expenses.ai.unavailable";
}
