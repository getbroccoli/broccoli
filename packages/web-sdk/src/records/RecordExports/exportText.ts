import { t } from "../../copy";
import { formatNumber } from "../../format";

/** What the records are called in the middle of a sentence, such as "claim" and "claims". */
export type RecordWords = { one: string; other: string };

/** "1 claim" or "42 claims". */
export function recordCountText(count: number, words: RecordWords): string {
  return `${formatNumber(count)} ${count === 1 ? words.one : words.other}`;
}

/** How much of the file the preview shows. */
export function rowCountText(shown: number, total: number): string {
  if (total === 1) return t("exports.oneRow");
  return t(shown < total ? "exports.firstRows" : "exports.allRows", {
    shown: formatNumber(shown),
    total: formatNumber(total),
  });
}

/** One sentence for each column with missing values. */
export function emptyColumnsText(columns: readonly { header: string; rowCount: number }[]): string {
  return columns
    .map(({ header, rowCount }) =>
      t(rowCount === 1 ? "exports.emptyOnRow" : "exports.emptyOnRows", {
        column: header,
        count: formatNumber(rowCount),
      }),
    )
    .join(" ");
}

/** Says that records of a past export are not in its new file. */
export function missingRecordsText(count: number): string {
  return count === 1
    ? t("exports.missingOne")
    : t("exports.missingCount", { count: formatNumber(count) });
}
