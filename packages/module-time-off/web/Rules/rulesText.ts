import { formatDays } from "@getbroccoli/web-sdk/format";
import { shortDate } from "@getbroccoli/web-sdk/terms";

import type { TermsTimeOffQuery } from "../__generated__/graphql";

import { t } from "../i18n";
import type { CarryOverRule } from "./carryOverValues";

/** A time off policy version's rules, as the terms' rows describe them. */
export type PolicyVersionText = Pick<
  NonNullable<TermsTimeOffQuery["terms"]>["timeOff"][number]["versions"][number],
  "balance" | "bankHolidays" | "leaveYearStart" | "yearlyEntitlement"
> & {
  /** Unset where it isn't read, and on rules history kept before days could carry over. */
  carryOver?: CarryOverRule | null;
  /** Unset on unpublished rules, which have no date until they are published. */
  startDate?: string | null;
};

/** The list's Annual leave cell from the version covering today; null: not offered. */
export function annualLeaveSummary(version: PolicyVersionText | null): string {
  if (!version) return t("terms.annualLeave.notOffered");
  if (version.balance === "UNLIMITED_BALANCE") return t("terms.rule.unlimited");
  if (version.balance === "NO_BALANCE") return t("terms.annualLeave.doesNotCount");
  return t(
    version.bankHolidays === "BANK_HOLIDAYS_INCLUDED_IN_ALLOWANCE"
      ? "terms.annualLeave.daysIncluded"
      : "terms.annualLeave.daysOnTop",
    { days: daysOf(version) },
  );
}

/** A time off type's rule line: how it counts, its allowance, what carries over and its leave year. */
export function ruleLine(version: PolicyVersionText): string {
  if (version.balance === "NO_BALANCE") return t("terms.rule.recorded");
  const leaveYear = leaveYearText(version);
  const carryOver = upperFirst(carryOverText(version) ?? "");
  return version.balance === "UNLIMITED_BALANCE"
    ? [t("terms.rule.unlimited"), leaveYear].join(" · ")
    : [t("terms.rule.fromBalance"), allowanceText(version), carryOver, leaveYear]
        .filter(Boolean)
        .join(" · ");
}

/** A planned version's line: "From 1 Jan 2027: 22 days a year, public holidays on top". */
export function plannedLine(version: PolicyVersionText): string {
  return t("terms.planned", {
    date: shortDate(version.startDate ?? ""),
    rule: ruleSummary(version),
  });
}

/**
 * How a version counts in a few words: "22 days a year, public holidays on top", "Unlimited". Says
 * that nothing carries over only when it did in the rules `before`.
 */
export function ruleSummary(version: RuleText, before?: RuleText | null): string {
  if (version.balance === "NO_BALANCE") return t("terms.rule.recordedLower");
  if (version.balance === "UNLIMITED_BALANCE") return t("terms.rule.unlimited");
  const carryOver =
    carryOverText(version) ??
    (before && carryOverText(before) ? t("terms.rule.carryOverNone") : null);
  return [allowanceText(version), carryOver].filter(Boolean).join(", ");
}

/** Whether both carry the same unused days over until the same day. */
export function sameCarryOver(first: RuleText, second: RuleText): boolean {
  return carryOverText(first) === carryOverText(second);
}

/** Rules as history keeps them, with lower-case enum values, as `ruleSummary` reads them. */
export function storedRuleText({
  balance,
  entitlementDays,
  bankHolidays,
  carryOver,
}: StoredRules): RuleText {
  return {
    balance: balance.toUpperCase() as RuleText["balance"],
    bankHolidays: bankHolidays?.toUpperCase() as RuleText["bankHolidays"],
    yearlyEntitlement: entitlementDays === null ? null : { days: entitlementDays, daysPerWeek: 5 },
    carryOver,
  };
}

/** Rules as history keeps them. */
export interface StoredRules {
  balance: string;
  entitlementDays: number | null;
  bankHolidays: string | null;
  carryOver?: RuleText["carryOver"];
}

/** What `ruleSummary` reads of a version. */
export type RuleText = Pick<
  PolicyVersionText,
  "balance" | "bankHolidays" | "yearlyEntitlement" | "carryOver"
>;

/** "up to 5 days carry over, use by 31 March"; null when nothing does. */
function carryOverText({ carryOver }: RuleText): string | null {
  if (!carryOver || carryOver.maxDays === 0) return null;
  const rule =
    carryOver.maxDays === null
      ? t("terms.rule.carryOverNoLimit")
      : t("terms.rule.carryOverUpTo", { days: formatDays(carryOver.maxDays) });
  return carryOver.useBy
    ? t("terms.rule.carryOverUseBy", { rule, date: dayAndMonth(carryOver.useBy) })
    : rule;
}

function allowanceText(version: RuleText): string {
  const included = version.bankHolidays === "BANK_HOLIDAYS_INCLUDED_IN_ALLOWANCE";
  const days = daysOf(version);
  const week = version.yearlyEntitlement?.daysPerWeek ?? 5;
  if (week === 5) return t(included ? "terms.rule.daysIncluded" : "terms.rule.daysOnTop", { days });
  return t(included ? "terms.rule.weekDaysIncluded" : "terms.rule.weekDaysOnTop", {
    days,
    week: String(week),
  });
}

function leaveYearText({ leaveYearStart }: PolicyVersionText): string {
  if (leaveYearStart?.kind === "LEAVE_YEAR_FROM_EMPLOYEE_START_DATE") {
    return t("terms.rule.leaveYearFromStart");
  }
  const date = dayAndMonth({ month: leaveYearStart?.month ?? 1, day: leaveYearStart?.day ?? 1 });
  return t("terms.rule.leaveYearFrom", { date });
}

/** "31 March". */
function dayAndMonth({ month, day }: { month: number; day: number }): string {
  return DAY_AND_MONTH.format(new Date(Date.UTC(2000, month - 1, day)));
}

function upperFirst(text: string): string {
  return text.charAt(0).toUpperCase() + text.slice(1);
}

function daysOf(version: RuleText): string {
  return String(version.yearlyEntitlement?.days ?? 0);
}

const DAY_AND_MONTH = new Intl.DateTimeFormat("en-GB", {
  day: "numeric",
  month: "long",
  timeZone: "UTC",
});
