import { shortDate } from "@getbroccoli/web-sdk/terms";

import { t } from "../i18n";
import { ruleSummary, type RuleText } from "../Rules/rulesText";

/** What saving own rules does: offers the type, gives or changes them, and the allowance follows. */
export function ownRulesSaveLine({
  firstName,
  typeName,
  startDate,
  today,
  alreadyOwn,
  offer,
}: {
  firstName: string;
  typeName: string;
  startDate: string;
  today: string;
  /** They have their own rules for the type on that date already. */
  alreadyOwn: boolean;
  /** Neither their terms nor they have rules for the type on that date. */
  offer: boolean;
}): string {
  const values = { name: firstName, type: typeName, date: shortDate(startDate) };
  const key = alreadyOwn
    ? "ownRules.saveChanges"
    : offer
      ? "ownRules.saveOffers"
      : "ownRules.saveGives";
  return withAllowance(t(key, values), firstName, startDate, today);
}

/** What saving a stop does: "Saving stops offering Sickness to Sam from 1 Jan 2027." */
export function ownRulesStopLine({
  firstName,
  typeName,
  startDate,
  today,
}: {
  firstName: string;
  typeName: string;
  startDate: string;
  today: string;
}): string {
  const values = { name: firstName, type: typeName, date: shortDate(startDate) };
  return withAllowance(t("ownRules.saveStops", values), firstName, startDate, today);
}

/** What saving a return to the terms' rules does, or taking the type away where they don't offer it. */
export function termsRulesSaveLine({
  firstName,
  typeName,
  termsName,
  termsOffer,
  startDate,
  today,
}: {
  firstName: string;
  typeName: string;
  termsName: string;
  /** The terms offer the type on that date. */
  termsOffer: boolean;
  startDate: string;
  today: string;
}): string {
  const values = { name: firstName, type: typeName, terms: termsName, date: shortDate(startDate) };
  const line = t(termsOffer ? "ownRules.saveBack" : "ownRules.saveTakesAway", values);
  return withAllowance(line, firstName, startDate, today);
}

/** "Sam’s own Annual leave saved." */
export function ownRulesSavedToast(firstName: string, typeName: string): string {
  return t("ownRules.saved", { name: firstName, type: typeName });
}

/**
 * "Sam is back on England and Wales’s Annual leave from 1 Jan 2027.", or "Family leave is no
 * longer offered to Sam from …" where the terms don't offer it.
 */
export function termsRulesSavedToast({
  firstName,
  typeName,
  termsName,
  termsOffer,
  startDate,
}: {
  firstName: string;
  typeName: string;
  termsName: string;
  termsOffer: boolean;
  startDate: string;
}): string {
  const values = { name: firstName, type: typeName, terms: termsName, date: shortDate(startDate) };
  return t(termsOffer ? "ownRules.back" : "ownRules.noLongerOffered", values);
}

/**
 * A type's rules as its row reads them: "20 days a year, public holidays on top", in days for the
 * person's own working week, recorded only, or `notOffered` for the person's own stop (no rules).
 */
export function describeRules(
  {
    rules,
    yearlyEntitlement,
  }: { rules: RuleText | null; yearlyEntitlement?: RuleText["yearlyEntitlement"] },
  notOffered: string,
) {
  if (!rules) return { text: notOffered };
  if (rules.balance === "NO_BALANCE") return { text: t("terms.rule.recorded") };
  return {
    text: ruleSummary({
      ...rules,
      yearlyEntitlement: yearlyEntitlement ?? rules.yearlyEntitlement,
    }),
  };
}

/** That the person's allowance is worked out again, when a change applies from today or earlier. */
export function allowanceNote({
  firstName,
  startDate,
  today,
}: {
  firstName: string;
  startDate: string;
  today: string;
}): string | null {
  return startDate <= today ? t("changeTerms.reworked", { name: firstName }) : null;
}

/** The save line, with the allowance sentence when the change applies from today or earlier. */
function withAllowance(line: string, firstName: string, startDate: string, today: string): string {
  return [line, allowanceNote({ firstName, startDate, today })].filter(Boolean).join(" ");
}
