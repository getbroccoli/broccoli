import { t } from "@/i18n";

/** The toast after a call that kept the viewer on the page: the result's `message`, else "Saved.". */
export function savedToastOf(resultJson: unknown): string {
  const message = (resultJson as { message?: unknown } | null)?.message;
  return typeof message === "string" && message.trim() !== "" ? message : t("appPages.saved");
}
