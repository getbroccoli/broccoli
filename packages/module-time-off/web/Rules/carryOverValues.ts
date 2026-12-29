import type { TimeOffRulesInput } from "../__generated__/graphql";
import { t } from "../i18n";
import { rulesInputOf, type RulesValues } from "./rulesValues";

/** A policy's rule: the most days that carry over, null for no limit, and the last day to use them. */
export interface CarryOverRule {
  maxDays: number | null;
  useBy: { month: number; day: number } | null;
}

/** How unused days carry over as a form holds it: the days as typed. */
export interface CarryOverValues {
  kind: "NONE" | "UP_TO" | "NO_LIMIT";
  days: string;
  /** The last day to use them; null when they don't expire. */
  useBy: CarryOverRule["useBy"];
}

/** A policy's rules with how its unused days carry over; a type's default rules have no such part. */
export type PolicyRulesValues = RulesValues & { carryOver: CarryOverValues };

/** A policy's rules as the API takes them. */
export type PolicyRulesInput = TimeOffRulesInput & { carryOver?: CarryOverRule | null };

/** The rules the form holds, with what carries over when the type uses an allowance. */
export function policyRulesInputOf(values: PolicyRulesValues): PolicyRulesInput {
  return { ...rulesInputOf(values), carryOver: carryOverInputOf(values) };
}

/** The form filled from a policy's rule; no rule, as on one that doesn't use an allowance, carries none. */
export function carryOverValuesOf(carryOver: CarryOverRule | null | undefined): CarryOverValues {
  if (!carryOver || carryOver.maxDays === 0) return { kind: "NONE", days: "", useBy: null };
  const useBy = carryOver.useBy && { month: carryOver.useBy.month, day: carryOver.useBy.day };
  return carryOver.maxDays === null
    ? { kind: "NO_LIMIT", days: "", useBy }
    : { kind: "UP_TO", days: String(carryOver.maxDays), useBy };
}

/** The rule the form holds, as the API takes it; null when the type doesn't use an allowance. */
export function carryOverInputOf({ balance, carryOver }: PolicyRulesValues): CarryOverRule | null {
  if (balance !== "BALANCE_FROM_ALLOWANCE") return null;
  if (carryOver.kind === "NONE") return { maxDays: 0, useBy: null };
  return {
    maxDays: carryOver.kind === "NO_LIMIT" ? null : Number(carryOver.days),
    useBy: carryOver.useBy,
  };
}

/** What is wrong with the most days that carry over: half days above 0, up to 366. */
export function carryOverError({ balance, carryOver }: PolicyRulesValues): string | undefined {
  if (balance !== "BALANCE_FROM_ALLOWANCE" || carryOver.kind !== "UP_TO") return undefined;
  const days = Number(carryOver.days);
  return days > 0 && days <= 366 && Number.isInteger(days * 2)
    ? undefined
    : t("terms.edit.carryOver.daysInvalid");
}

/** Whether more days carry over than UK law normally lets a policy at its 28-day minimum. */
export function carriesOverUkLimit(values: PolicyRulesValues): boolean {
  const atMinimum =
    values.balance === "BALANCE_FROM_ALLOWANCE" && Number(values.days) === (values.onTop ? 20 : 28);
  const { kind, days } = values.carryOver;
  return atMinimum && (kind === "NO_LIMIT" || (kind === "UP_TO" && Number(days) > 8));
}
