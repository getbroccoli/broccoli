import { dayMonthYear, formatDays } from "@getbroccoli/web-sdk/format";

import type { PersonTimeOff_EmployeeFragment } from "../__generated__/graphql";
import { t } from "../i18n";

type CarryOver = Pick<
  NonNullable<PersonTimeOff_EmployeeFragment["timeOffTypes"]>[number],
  "carryOverExpiry" | "nextCarryOver"
>;

/** The card's sentences on carried-over days: the ones that will expire, then what carries over next. */
export function carryOverSentences({ carryOverExpiry, nextCarryOver }: CarryOver): string[] {
  return [
    ...(carryOverExpiry && carryOverExpiry.days > 0
      ? [
          t("people.panel.timeOff.carryOverExpiry", {
            days: formatDays(carryOverExpiry.days),
            date: dayMonthYear(carryOverExpiry.date),
          }),
        ]
      : []),
    ...(nextCarryOver ? [nextSentence(nextCarryOver)] : []),
  ];
}

function nextSentence({
  days,
  maxDays,
  expiresOn,
}: NonNullable<CarryOver["nextCarryOver"]>): string {
  const date = expiresOn && dayMonthYear(expiresOn);
  if (days !== null) {
    return date
      ? t("people.panel.timeOff.nextCarryOver.setUseBy", { days: formatDays(days), date })
      : t("people.panel.timeOff.nextCarryOver.set", { days: formatDays(days) });
  }
  if (maxDays === null) {
    return date
      ? t("people.panel.timeOff.nextCarryOver.allUseBy", { date })
      : t("people.panel.timeOff.nextCarryOver.all");
  }
  return date
    ? t("people.panel.timeOff.nextCarryOver.upToUseBy", { days: formatDays(maxDays), date })
    : t("people.panel.timeOff.nextCarryOver.upTo", { days: formatDays(maxDays) });
}
