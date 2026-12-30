import { and, eq, sql } from "@getbroccoli/sdk/db";

import { expenseClaims } from "./expenseClaimsTable";
import { expenses } from "./expensesTable";

/** The title a caller sees. A blank title is "Claim of {day}", in the same words as the screen. */
export function claimTitleSql() {
  return sql`coalesce(nullif(btrim(${expenseClaims.title}), ''), 'Claim of ' || ${dayText(claimSubmittedDaySql())})`;
}

/** The calendar day the claim was submitted, in London. */
export function claimSubmittedDaySql() {
  return sql`(${expenseClaims.submittedAt} at time zone 'Europe/London')::date`;
}

/** Who approved the claim's expenses, the person `approvalsOf` answers; null while nobody did. */
export function claimApproverSql() {
  return sql`(select ${expenses.decidedByEmployeeId} from ${expenses}
    where ${and(eq(expenses.claimId, expenseClaims.id), eq(expenses.status, "approved"))}
    order by ${expenses.id} limit 1)`;
}

/** `formatDay` in SQL: "8 Sept 2026", as en-GB alone shortens September to four letters. */
function dayText(day: ReturnType<typeof sql>) {
  return sql`replace(to_char(${day}, 'FMDD Mon YYYY'), 'Sep', 'Sept')`;
}
