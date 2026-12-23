import { t } from "@/i18n";

/** The dot beside the name of a view whose changes are not saved. */
export function ListViewChangedDot() {
  return (
    <span
      role="img"
      aria-label={t("processes.list.viewChanged")}
      className="size-1.5 shrink-0 rounded-full bg-brand"
    />
  );
}
