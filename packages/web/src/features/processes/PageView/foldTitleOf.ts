import { t } from "@/i18n";

/** A folded list's button text: its title and row count, with a plus when more pages follow. */
export function foldTitleOf(title: string, count: number, hasMore: boolean): string {
  return t(hasMore ? "processes.list.foldMore" : "processes.list.fold", {
    title,
    count: String(count),
  });
}
