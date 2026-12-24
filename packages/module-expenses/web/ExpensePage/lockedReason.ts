import type { ExpensePartsFragment } from "../__generated__/graphql";
import { t } from "../i18n";

/** Whether an expense is out of any claim, so its employee can change, delete or claim it. */
export function isClaimable({ status }: Pick<ExpensePartsFragment, "status">): boolean {
  return status === "NOT_CLAIMED" || status === "REJECTED";
}

/** Why the person reading an expense can't change it; undefined when they can. */
export function lockedReason(
  expense: Pick<ExpensePartsFragment, "status" | "employeeId"> & {
    access: { canUpdate: boolean };
  },
  viewerEmployeeId: string | undefined,
): string | undefined {
  if (expense.status === "APPROVED") return t("expense.locked.approved");
  if (expense.status === "SUBMITTED") {
    return expense.employeeId === viewerEmployeeId
      ? t("expense.locked.submitted")
      : t("expense.locked.inClaim");
  }
  return expense.access.canUpdate ? undefined : t("expense.locked.noAccess");
}
