import { calendarDayOf, weekdayDay } from "@getbroccoli/web-sdk/format";

import type { BankAccountInput, BankDetailsCard_DetailsFragment } from "@/__generated__/graphql";
import { t } from "@/i18n";

/** The bank details form as typed; the API ignores dashes and spaces in the numbers. */
export type BankDraft = {
  accountName: string;
  sortCode: string;
  accountNumber: string;
  rollNumber: string;
};

export const BANK_FIELDS = ["accountName", "sortCode", "accountNumber", "rollNumber"] as const;

/** A stored six-digit sort code in pairs: "20-15-75". */
export function formatSortCode(sortCode: string): string {
  return sortCode.match(/../g)?.join("-") ?? sortCode;
}

/** The form for stored details: their four fields only, since the API refuses any other. */
export function bankDraftOf(
  account: NonNullable<BankDetailsCard_DetailsFragment["account"]>,
): BankDraft {
  return {
    accountName: account.accountName,
    sortCode: formatSortCode(account.sortCode),
    accountNumber: account.accountNumber,
    rollNumber: account.rollNumber ?? "",
  };
}

/** The form's details to send, an empty roll number as none. */
export function bankAccountInput(draft: BankDraft): BankAccountInput {
  return { ...draft, rollNumber: draft.rollNumber.trim() || null };
}

/** The London day the details last changed, in the app's day format: "Sat 14 Mar 2026". */
export function lastChangedText(changedAt: string): string {
  const day = calendarDayOf(new Date(changedAt), "Europe/London");
  return `${weekdayDay(day)} ${day.slice(0, 4)}`;
}

/** Each refused field's message, by form field, from the API's `account.<field>` errors. */
export function bankFieldErrors(
  fields: readonly { field: string; code: string }[],
): Partial<Record<keyof BankDraft, string>> {
  return Object.fromEntries(
    fields.flatMap(({ field, code }) => {
      const name = BANK_FIELDS.find((key) => field === `account.${key}`);
      return name ? [[name, fieldErrorText(name, code)]] : [];
    }),
  );
}

function fieldErrorText(field: keyof BankDraft, code: string): string {
  if (code === "too_long") {
    return t("people.bankDetails.error.tooLong", { max: field === "rollNumber" ? "18" : "140" });
  }
  return t(`people.bankDetails.error.${field}`);
}
