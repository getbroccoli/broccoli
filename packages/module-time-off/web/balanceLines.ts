import { dayMonthYear, formatDays } from "@getbroccoli/web-sdk/format";

import { t } from "./i18n";
import type { DialogMode } from "./timeOffRequestText";

/** One line of the dialog's balance strip. */
export interface BalanceLine {
  label: string | null;
  before: number | null;
  after: number | null;
  over: string | null;
  /** Carried-over days that will have expired before the leave, and what is left without them. */
  expiring: string | null;
  unlimited: string | null;
}

/** The balance strip's lines, one per leave year, labelled by year when there are several. */
export function balanceLines(
  balances: readonly {
    periodStart: string;
    balance: "BALANCE_FROM_ALLOWANCE" | "UNLIMITED_BALANCE" | "NO_BALANCE";
    remainingBefore: number | null;
    remainingAfter: number | null;
    usedAfter: number;
    expiringCarriedOver: { days: number; date: string } | null;
  }[],
  firstName: string,
  mode: DialogMode = "book",
): BalanceLine[] {
  return balances.map((change) => {
    const label = balances.length > 1 ? `${change.periodStart.slice(0, 4)}:` : null;
    if (change.remainingBefore === null || change.remainingAfter === null) {
      return {
        label,
        before: null,
        after: null,
        over: null,
        expiring: null,
        unlimited: t("timeOff.text.unlimited", { days: formatDays(change.usedAfter) }),
      };
    }
    const over =
      change.remainingAfter < 0
        ? mode === "book"
          ? t("timeOff.text.over", { days: formatDays(-change.remainingAfter), name: firstName })
          : t("timeOff.text.overRequest", { days: formatDays(-change.remainingAfter) })
        : null;
    return {
      label,
      before: change.remainingBefore,
      after: change.remainingAfter,
      over,
      expiring:
        change.expiringCarriedOver &&
        t("timeOff.text.carriedOverExpires", {
          days: formatDays(change.expiringCarriedOver.days),
          date: dayMonthYear(change.expiringCarriedOver.date),
          left: formatDays(change.remainingAfter - change.expiringCarriedOver.days),
        }),
      unlimited: null,
    };
  });
}

/** Every day a person can take in the leave year: the allowance and the days carried over. */
export function daysInYear(type: {
  entitlement?: number | null;
  carriedOver?: number | null;
}): number {
  return (type.entitlement ?? 0) + (type.carriedOver ?? 0);
}
