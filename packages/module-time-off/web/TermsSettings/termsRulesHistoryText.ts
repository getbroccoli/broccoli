import type { HistoryChange } from "@getbroccoli/web-sdk/people";
import { datedChange, shortDate } from "@getbroccoli/web-sdk/terms";

import { t } from "../i18n";
import { ruleSummary, sameCarryOver, type StoredRules, storedRuleText } from "../Rules/rulesText";

/**
 * A change to a set of terms' rules for a type, or its stop, as the words after its author, dated
 * unless it applies from the day it was made: "changed Annual leave to 22 days a year from 1 Jan
 * 2027"; null for a field that is no type's rules.
 */
export function termsRulesChangeSentence({
  field,
  oldValue,
  newValue,
  newLabel,
  madeOn,
}: HistoryChange & { madeOn: string }): string | null {
  if (!field.startsWith("timeOff.")) return null;
  const type = newLabel ?? "";
  const stop = stopSentence(type, oldValue, newValue, madeOn);
  if (stop) return stop;
  const rules = parseValue<RulesValue>(newValue);
  const before = parseValue<RulesValue>(oldValue);
  if (!rules) {
    return (
      before &&
      t("terms.history.rulesCancelled", {
        type,
        date: before.startDate ? shortDate(before.startDate) : "",
      })
    );
  }
  const rule = ruleSummary(storedRuleText(rules), before && storedRuleText(before));
  if (!before) {
    return rules.startDate !== null && rules.startDate !== madeOn
      ? t("terms.history.offeredFrom", {
          type,
          rule: upperFirst(rule),
          date: rules.startDate ? shortDate(rules.startDate) : "",
        })
      : t("terms.history.offered", { type, rule: upperFirst(rule) });
  }
  const change = onlyDaysChanged(before, rules)
    ? t("terms.history.daysChanged", { type, days: String(rules.entitlementDays) })
    : t("terms.history.rulesChanged", { type, rule: lowerFirst(rule) });
  return datedChange(change, rules.startDate, madeOn);
}

function onlyDaysChanged(before: RulesValue, rules: RulesValue): boolean {
  return (
    rules.balance === "balance_from_allowance" &&
    before.balance === rules.balance &&
    before.bankHolidays === rules.bankHolidays &&
    sameCarryOver(storedRuleText(before), storedRuleText(rules))
  );
}

/** A type's rules as the history keeps them; enum values in lower case. */
interface RulesValue extends StoredRules {
  startDate: string | null;
}

/** A stop as history keeps it: the first day the type is not offered. */
type StopValue = { stopDate: string } | RulesValue;

/** "stopped offering Family leave from 1 Jan 2027", or its cancel; null for a change of rules. */
function stopSentence(
  type: string,
  oldValue: string | null,
  newValue: string | null,
  madeOn: string,
): string | null {
  const stop = parseValue<StopValue>(newValue);
  if (stop && "stopDate" in stop) {
    return stop.stopDate === madeOn
      ? t("terms.history.stopped", { type })
      : t("terms.history.stoppedFrom", { type, date: shortDate(stop.stopDate) });
  }
  const before = parseValue<StopValue>(oldValue);
  return before && "stopDate" in before
    ? t("terms.history.stopCancelled", { type, date: shortDate(before.stopDate) })
    : null;
}

function parseValue<V>(value: string | null): V | null {
  return value === null ? null : (JSON.parse(value) as V);
}

function lowerFirst(text: string): string {
  return text.charAt(0).toLowerCase() + text.slice(1);
}

function upperFirst(text: string): string {
  return text.charAt(0).toUpperCase() + text.slice(1);
}
