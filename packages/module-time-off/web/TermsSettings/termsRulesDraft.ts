import { type PublishChange, shortDate } from "@getbroccoli/web-sdk/terms";

import type { TimeOffRulesInput } from "../__generated__/graphql";

import { t } from "../i18n";
import {
  carryOverError,
  carryOverInputOf,
  carryOverValuesOf,
  type PolicyRulesValues,
} from "../Rules/carryOverValues";
import { ruleSummary, type RuleText, sameCarryOver } from "../Rules/rulesText";
import { daysError, rulesInputOf, rulesValuesOf } from "../Rules/rulesValues";

/** A box in "What changes": the new value, and from when. */
export type ChangeBox = Omit<PublishChange, "replacesPlanned">;

/** A time off type's rules form; `offer` when the terms don't offer the type today. */
export type RulesDraft = PolicyRulesValues & { offer: boolean };

/**
 * The rules form filled from rules, the unpublished ones else today's, or from the type's default
 * rules; `offer` while the terms don't offer the type today.
 */
export function rulesDraftOf(
  version: RuleText | null,
  defaultRules: TimeOffRulesInput,
  offer: boolean,
): RulesDraft {
  const rules = version
    ? { ...version, entitlementDays: version.yearlyEntitlement?.days ?? null }
    : defaultRules;
  return { offer, ...rulesValuesOf(rules), carryOver: carryOverValuesOf(version?.carryOver) };
}

/** What is wrong with the rules form, by field; empty when it can be saved. */
export function rulesErrors(draft: RulesDraft): Partial<Record<"days" | "carryOver", string>> {
  const days = daysError(draft);
  const carryOver = carryOverError(draft);
  return { ...(days && { days }), ...(carryOver && { carryOver }) };
}

/** The rules the form holds as a version, for the lines that describe it. */
export function ruleTextOf(draft: RulesDraft) {
  const input = rulesInputOf(draft);
  return {
    balance: input.balance,
    bankHolidays: input.bankHolidays,
    yearlyEntitlement:
      input.entitlementDays === null ? null : { days: input.entitlementDays, daysPerWeek: 5 },
    carryOver: carryOverInputOf(draft),
  };
}

/** Whether `next` only changes the days, keeping how the type counts, its bank holidays and what carries over. */
export function changesOnlyDays(next: RuleText, current: RuleText | null): boolean {
  return (
    current !== null &&
    current.balance === "BALANCE_FROM_ALLOWANCE" &&
    next.balance === current.balance &&
    next.bankHolidays === current.bankHolidays &&
    sameCarryOver(next, current)
  );
}

/** A box in "What changes" for a stop: "Family leave: not offered", and from when. */
export function stopChangeBox(typeName: string, startDate: string): ChangeBox {
  return { title: t("terms.edit.stop.change", { type: typeName }), detail: fromDate(startDate) };
}

/** The box in "What changes" for a type: "Annual leave: 20 → 22 days", and from when. */
export function rulesChangeBox(
  typeName: string,
  next: RuleText,
  current: RuleText | null,
  startDate: string,
): ChangeBox {
  const rule = ruleSummary(next, current);
  if (!current) {
    return {
      title: t("terms.edit.rules.offerTitle", { type: typeName, rule: upperFirst(rule) }),
      detail: fromDate(startDate),
    };
  }
  if (changesOnlyDays(next, current)) {
    return {
      title: t("terms.edit.rules.daysTitle", {
        type: typeName,
        before: String(current.yearlyEntitlement?.days ?? 0),
        after: String(next.yearlyEntitlement?.days ?? 0),
      }),
      detail: bankHolidaysStay(current, startDate),
    };
  }
  return {
    title: t("terms.edit.rules.ruleTitle", { type: typeName, rule: upperFirst(rule) }),
    detail: fromDate(startDate),
  };
}

/** "From 1 Jan 2027, public holidays still on top". */
function bankHolidaysStay(current: RuleText, startDate: string): string {
  const included = current.bankHolidays === "BANK_HOLIDAYS_INCLUDED_IN_ALLOWANCE";
  return t(included ? "terms.edit.rules.fromDateIncluded" : "terms.edit.rules.fromDateOnTop", {
    date: shortDate(startDate),
  });
}

/** "From 1 Dec 2026." */
function fromDate(startDate: string): string {
  return t("terms.edit.fromDate", { date: shortDate(startDate) });
}

function upperFirst(text: string): string {
  return text.charAt(0).toUpperCase() + text.slice(1);
}
