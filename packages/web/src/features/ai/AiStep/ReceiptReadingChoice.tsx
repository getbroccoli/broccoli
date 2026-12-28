import { Checkbox, Label } from "@getbroccoli/web-sdk/ui";

import { t } from "@/i18n";

type Props = {
  checked: boolean;
  onChange: (checked: boolean) => void;
  /** Why receipts can't be read with the AI chosen; undefined when they can. */
  unavailable?: string;
  disabled: boolean;
};

/** Asks whether receipts may be read with AI, saying where they are sent. */
export function ReceiptReadingChoice({ checked, onChange, unavailable, disabled }: Props) {
  return (
    <div className="flex items-start gap-3.5 rounded-xl border border-border px-4 py-3.5">
      <Checkbox
        id="setup-receipt-reading"
        checked={checked && !unavailable}
        disabled={disabled || !!unavailable}
        aria-describedby="setup-receipt-reading-detail"
        onCheckedChange={onChange}
      />
      <div className="flex flex-col gap-1">
        <Label htmlFor="setup-receipt-reading">{t("settings.ai.receiptReading")}</Label>
        <p
          id="setup-receipt-reading-detail"
          className="text-sm leading-relaxed text-muted-foreground"
        >
          {unavailable ??
            `${t("settings.ai.receiptReadingDetail")} ${t("setup.ai.receiptReadingLater")}`}
        </p>
      </div>
    </div>
  );
}
