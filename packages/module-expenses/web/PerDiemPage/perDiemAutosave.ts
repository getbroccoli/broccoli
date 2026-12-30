import { type AutosaveRules, mergeFields, type Problems } from "../autosave";
import { t } from "../i18n";

import { MAX_DAYS, perDiemPeriods, type PerDiemValues } from "./perDiemValues";

/** How a trip's fields save by themselves. */
export const perDiemAutosave: AutosaveRules<PerDiemValues> = {
  problems: tripProblems,
  isPick: (before, after) => picksOf(before) !== picksOf(after),
  merge: mergeFields,
};

function tripProblems({ leaveAt, returnAt }: PerDiemValues): Problems {
  if (!leaveAt || !returnAt) {
    const missing = { text: t("perDiem.timesInvalid"), input: "" };
    return { ...(!leaveAt && { leaveAt: missing }), ...(!returnAt && { returnAt: missing }) };
  }
  const periods = perDiemPeriods(leaveAt, returnAt).length;
  if (periods > 0 && periods <= MAX_DAYS) return {};
  const text = t(periods === 0 ? "perDiem.beforeLeave" : "perDiem.tooLong");
  return { returnAt: { text, input: `${leaveAt}/${returnAt}` } };
}

/** All that is picked rather than typed: everything but the description and the times of day. */
function picksOf({ leaveAt, returnAt, placeId, meals, days }: PerDiemValues): string {
  return JSON.stringify([leaveAt.split("T")[0], returnAt.split("T")[0], placeId, meals, days]);
}
