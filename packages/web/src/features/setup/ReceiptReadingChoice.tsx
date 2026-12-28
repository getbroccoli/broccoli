import { Checkbox, Label } from "@getbroccoli/web-sdk/ui";

import { t } from "@/i18n";

type Props = {
  checked: boolean;
  onChange: (checked: boolean) => void;
  disabled?: boolean;
};

/** Asks whether receipts may be read with AI, saying where they are sent. */
export function ReceiptReadingChoice({ checked, onChange, disabled }: Props) {
  return (
    <div className="flex items-start gap-3">
      <Checkbox
        id="setup-receipt-reading"
        className="mt-0.5"
        checked={checked}
        disabled={disabled}
        aria-describedby="setup-receipt-reading-detail"
        onCheckedChange={onChange}
      />
      <div className="flex flex-col gap-1">
        <Label htmlFor="setup-receipt-reading">{t("settings.ai.receiptReading")}</Label>
        <p
          id="setup-receipt-reading-detail"
          className="text-sm leading-relaxed text-muted-foreground"
        >
          {t("settings.ai.receiptReadingDetail")} {t("setup.receiptReading.later")}
        </p>
      </div>
    </div>
  );
}
