import { t } from "@/i18n";

import type { DraftView } from "../definition";
import type { Choice } from "../fields";

/** What a step's day may be counted from; its own start only for the day it is due. */
export function dayAnchors({ recordType }: DraftView, use: "due" | "start"): Choice[] {
  const anchors =
    use === "due" ? (["step_start", "process_start"] as const) : (["process_start"] as const);
  return [
    ...anchors.map((value) => ({ value, label: t(`processBuilder.day.option.${value}`) })),
    ...(recordType?.dateFields ?? []).map(({ name, label }) => ({ value: `date:${name}`, label })),
  ];
}
