import { t } from "../../copy";
import { dayMonthYear } from "../../format";
import { authorNameOf } from "../authorNameOf";

/** Who added a file and when, in one sentence. */
export function addedText(addedBy: Parameters<typeof authorNameOf>[0], addedAt: string): string {
  const name = authorNameOf(addedBy);
  return t("attachments.addedBy", { name, date: dayMonthYear(addedAt.slice(0, 10)) });
}
