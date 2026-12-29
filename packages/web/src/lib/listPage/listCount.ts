import { t } from "@/i18n";

export type ListCountInput = {
  label: string;
  labelPlural: string;
  loaded: number;
  more?: boolean;
  total?: number | null;
};

/** A count for the current result, with a lower bound when the server omits its total. */
export function listCount({ loaded, more, total, label, labelPlural }: ListCountInput) {
  const count = loaded.toLocaleString("en-GB");
  const name = (loaded === 1 && !more ? label : labelPlural).toLowerCase();
  if (more && total != null && total > loaded) {
    const end = total.toLocaleString("en-GB");
    return {
      text: t("processes.list.progress", { count, total: end, label: name }),
      compact: t("processes.list.compactProgress", { count, total: end }),
    };
  }
  const compact = more ? t("processes.list.lowerBound", { count }) : count;
  return { text: t("processes.list.total", { count: compact, label: name }), compact };
}
