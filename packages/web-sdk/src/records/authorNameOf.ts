import { t } from "../copy";

/** Who did something to a record, as the screen names them. */
export function authorNameOf(author: {
  kind: string;
  email: string | null;
  name: string | null;
}): string {
  if (author.kind === "BROCCOLI_ITSELF") return t("attachments.broccoli");
  return author.name ?? author.email ?? t("attachments.someone");
}
