import type { ExpensePartsFragment } from "../__generated__/graphql";
import { expenseName } from "../expenseText";
import { caughtFailureText } from "../failureText";
import { t } from "../i18n";

/** What Claim now needs of the expense it just saved. */
export type SavedExpense = Pick<
  ExpensePartsFragment,
  "id" | "kind" | "merchant" | "description" | "mileage"
> & {
  warnings: readonly { text: string }[];
};

/** Whether the saved expense went in, or why it is only saved. */
export type ClaimNowOutcome = { claimed: true } | { claimed: false; reason: string };

/** Claims a just saved expense alone. A warning keeps it back, so the person reads it first. */
export async function claimSaved(
  expense: SavedExpense,
  claim: (expenseIds: string[], title: string) => Promise<void>,
): Promise<ClaimNowOutcome> {
  if (expense.warnings.length > 0) {
    return { claimed: false, reason: t("newExpense.checkWarning") };
  }
  const name = expenseName(expense);
  try {
    await claim([expense.id], titleOf(name));
    return { claimed: true };
  } catch (error) {
    return { claimed: false, reason: caughtFailureText(error) };
  }
}

/** The name cut to a claim's title, without half an emoji at the end. */
function titleOf(name: string): string {
  return name.slice(0, CLAIM_TITLE_MAX).replace(/[\uD800-\uDBFF]$/, "");
}

/** The API's limit on a claim's title. */
export const CLAIM_TITLE_MAX = 120;
