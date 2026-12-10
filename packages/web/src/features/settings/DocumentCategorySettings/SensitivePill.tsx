import { t } from "@/i18n";

/** Marks a category only the profiles whose grants name it reach, and the owner. */
export function SensitivePill() {
  return (
    <span className="shrink-0 rounded-full bg-destructive/10 px-2 py-0.5 text-[11px] font-medium whitespace-nowrap text-destructive">
      {t("settings.documents.sensitive")}
    </span>
  );
}
