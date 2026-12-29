import { t } from "@/i18n";

/** The Add button of several files: how many it adds, or which one is being added. */
export function submitText(count: number, position: number): string {
  if (position > 0) {
    return t("documents.add.progress", { position: String(position), count: String(count) });
  }
  if (count === 0) return t("documents.add.submit");
  return count === 1
    ? t("documents.add.submitOne")
    : t("documents.add.submitSeveral", { count: String(count) });
}

export function addedText(count: number): string {
  return count === 1
    ? t("documents.add.added")
    : t("documents.add.addedSeveral", { count: String(count) });
}

/** How many documents of the last add were not added. */
export function notAddedText({ total, left }: { total: number; left: number }): string {
  if (total === 1) return t("documents.add.notAdded");
  return left === 1
    ? t("documents.add.notAddedOne", { total: String(total) })
    : t("documents.add.notAddedSeveral", { left: String(left), total: String(total) });
}
