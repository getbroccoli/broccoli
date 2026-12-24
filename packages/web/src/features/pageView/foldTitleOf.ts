import { t } from "@/i18n";

/** A row count as text, with a plus when more pages follow. */
export function countTextOf(count: number, hasMore: boolean): string {
  return hasMore ? `${count}+` : String(count);
}

/** A folded list's button text: its title and row count, with a plus when more pages follow. */
export function foldTitleOf(title: string, count: number, hasMore: boolean): string {
  return t(hasMore ? "processes.list.foldMore" : "processes.list.fold", {
    title,
    count: String(count),
  });
}
