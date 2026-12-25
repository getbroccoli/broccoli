import type { HistoryChange } from "@getbroccoli/web-sdk/people";
import { shortDate } from "@getbroccoli/web-sdk/terms";

import { t } from "../i18n";
import { ruleSummary, type StoredRules, storedRuleText } from "../Rules/rulesText";

/**
 * A change to a person's own rules for a type, as the words after its author in their history:
 * "gave them their own Annual leave, …", a change, a return to their terms' rules, a stop or a
 * cancellation; null for a field that is no type's rules.
 */
export function ownRulesChangeSentence({
  field,
  oldValue,
  newValue,
  oldLabel,
  newLabel,
}: HistoryChange): string | null {
  if (!field.startsWith("timeOff.")) return null;
  return rulesSentence(oldValue, newValue, newLabel ?? oldLabel ?? "");
}

/**
 * A change to the person's own rules for a type: given, changed, stopped, given back to the terms,
 * or a planned change cancelled (no new value). Null for a line in another shape, such as
 * Publish's.
 */
function rulesSentence(
  oldValue: string | null,
  newValue: string | null,
  typeName: string,
): string | null {
  const before = parseRulesChange(oldValue);
  const after = parseRulesChange(newValue);
  if (!after) {
    return (
      before &&
      t("ownRules.history.cancelled", { type: typeName, date: shortDate(before.startDate) })
    );
  }
  const date = shortDate(after.startDate);
  if (after.notOffered) return t("ownRules.history.stopped", { type: typeName, date });
  if (!after.rules) return t("ownRules.history.back", { type: typeName, date });
  // Mid-sentence: "to unlimited", not "to Unlimited".
  const rule = ruleSummary(
    storedRuleText(after.rules),
    before?.rules && storedRuleText(before.rules),
  );
  return t(before?.rules ? "ownRules.history.changed" : "ownRules.history.gave", {
    type: typeName,
    rule: rule.charAt(0).toLowerCase() + rule.slice(1),
    date,
  });
}

/**
 * An own-rules change's stored value: the rules, null for the terms', or not offered, and the date
 * they apply from.
 */
type RulesChange = {
  startDate: string;
  notOffered?: true;
  rules: StoredRules | null;
};

function parseRulesChange(value: string | null): RulesChange | null {
  const parsed = value === null ? null : (JSON.parse(value) as Partial<RulesChange>);
  return parsed && ("rules" in parsed || "notOffered" in parsed) ? (parsed as RulesChange) : null;
}
