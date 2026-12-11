import { t } from "../../copy";
import { dayMonthYear } from "../../format";

/** Who added a file and when, in one sentence. */
export function addedText(
  addedBy: { kind: string; email: string | null; name: string | null },
  addedAt: string,
): string {
  const name =
    addedBy.kind === "BROCCOLI_ITSELF"
      ? t("attachments.broccoli")
      : (addedBy.name ?? addedBy.email ?? t("attachments.someone"));
  return t("attachments.addedBy", { name, date: dayMonthYear(addedAt.slice(0, 10)) });
}
