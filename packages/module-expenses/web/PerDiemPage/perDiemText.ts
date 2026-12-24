import { formatMoneyValue } from "@getbroccoli/web-sdk/format";

import type { PerDiemMeal, PerDiemRule } from "../__generated__/graphql";
import { dayText } from "../dayText";
import type { Money } from "../expenseText";
import { shownRate } from "../foreignText";
import { t } from "../i18n";

/** One part of a period's amount, in the place's currency; a meal provided abroad is negative. */
export type PerDiemPart = { rule: PerDiemRule; meal?: PerDiemMeal | null; amount: Money };

export type PerDiemConversion = { currency: string; rate: string; rateDate: string };

/** "Mon 21 Dec, 07:30 – 21:15 · 13 h 45 min", or both days when the period runs past midnight. */
export function periodText(start: string, end: string): string {
  const [startDay = "", startTime = ""] = start.split("T");
  const [endDay = "", endTime = ""] = end.split("T");
  const duration = durationText((Date.parse(`${end}Z`) - Date.parse(`${start}Z`)) / 60_000);
  return startDay === endDay
    ? t("perDiem.periodOneDay", { day: dayText(startDay), startTime, endTime, duration })
    : t("perDiem.periodDays", {
        startDay: dayText(startDay),
        startTime,
        endDay: dayText(endDay),
        endTime,
        duration,
      });
}

/** "10 hours or more £10.00 + still away after 8pm £10.00", or "24 hours €117.00 − breakfast €23.40". */
export function partsText(parts: readonly PerDiemPart[]): string {
  if (parts.length === 0) return t("perDiem.underFiveHours");
  const text = parts
    .map(({ rule, meal, amount }, index) => {
      const minor = BigInt(amount.minor);
      const label = meal ? t(`perDiem.meal.${meal}`).toLowerCase() : t(`perDiem.rule.${rule}`);
      const shown =
        minor === 0n
          ? ""
          : ` ${formatMoneyValue({ ...amount, minor: `${minor < 0n ? -minor : minor}` })}`;
      const joiner = index === 0 ? "" : minor < 0n ? " − " : " + ";
      return `${joiner}${label}${shown}`;
    })
    .join("");
  return text.charAt(0).toUpperCase() + text.slice(1);
}

/** "Paid back at 1 EUR = 0.8612 GBP, the ECB rate for Mon 4 Jan.", one sentence per currency. */
export function conversionText(conversions: readonly PerDiemConversion[], to: string): string {
  return conversions
    .map(({ currency, rate, rateDate }) =>
      t("perDiem.conversion", {
        from: currency,
        rate: shownRate(rate),
        to,
        day: dayText(rateDate),
      }),
    )
    .join(" ");
}

function durationText(minutes: number): string {
  if (minutes === 24 * 60) return t("perDiem.fullDay");
  const hours = Math.floor(minutes / 60);
  const rest = minutes % 60;
  return rest === 0
    ? t("perDiem.hours", { hours: `${hours}` })
    : t("perDiem.hoursMinutes", { hours: `${hours}`, minutes: `${rest}` });
}
