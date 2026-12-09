import { shortDate } from "@getbroccoli/web-sdk/terms";

import { t } from "@/i18n";

/** What saving an own week does: gives or changes it, then what modules say it does to them. */
export function ownWeekSaveLine({
  firstName,
  startDate,
  alreadyOwn,
  notes,
}: {
  firstName: string;
  startDate: string;
  /** They have their own week on that date already. */
  alreadyOwn: boolean;
  /** What modules say the change does to them, such as the allowance being worked out again. */
  notes: readonly string[];
}): string {
  const values = { name: firstName, date: shortDate(startDate) };
  return [t(alreadyOwn ? "ownWeek.saveChanges" : "ownWeek.saveGives", values), ...notes].join(" ");
}

/** What saving a return to the terms' week does, then what modules say it does to them. */
export function termsWeekSaveLine({
  firstName,
  termsName,
  startDate,
  notes,
}: {
  firstName: string;
  termsName: string;
  startDate: string;
  notes: readonly string[];
}): string {
  const values = { name: firstName, terms: termsName, date: shortDate(startDate) };
  return [t("ownWeek.saveBack", values), ...notes].join(" ");
}

/** "Sam’s own working week saved." */
export function ownWeekSavedToast(firstName: string): string {
  return t("ownWeek.saved", { name: firstName });
}

/** "Sam is back on England and Wales’s week from 1 Sep 2027." */
export function termsWeekSavedToast({
  firstName,
  termsName,
  startDate,
}: {
  firstName: string;
  termsName: string;
  startDate: string;
}): string {
  return t("ownWeek.back", { name: firstName, terms: termsName, date: shortDate(startDate) });
}
