import { t } from "../i18n";

/** Shown when the labels query fails to return data. */
export function LoadFailed() {
  return <p className="text-sm text-muted-foreground">{t("labels.loadFailed")}</p>;
}
