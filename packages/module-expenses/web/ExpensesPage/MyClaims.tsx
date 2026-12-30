import { AppRecordList } from "@getbroccoli/web-sdk/records";
import { useNavigate } from "@getbroccoli/web-sdk/router";

import type { ExpenseClaimPartsFragment } from "../__generated__/graphql";
import { claimWait } from "../claimWait";
import { t } from "../i18n";
import { openedFrom } from "../listOrigin";
import { useClaimRows } from "../listRows";
import { type PayPeopleRead, personName, usePayPeople } from "../Management/payPeople";

/** The claims the person sent, newest first; each opens its page. */
export function MyClaims() {
  const navigate = useNavigate();
  const { rows, onRowsShown, notice } = useClaimRows();
  const holders = usePayPeople([...rows.values()].map((row) => row.approvalHolder?.employeeId));

  return (
    <>
      {notice}
      <AppRecordList
        list={{ moduleId: "expenses", path: "/expenses" }}
        recordType="expenses.Claim"
        filter={[{ field: "employee", isMe: true }]}
        columns={["title", "submitted", "status", "total"]}
        optionalColumns={["approver", "paidOn", "paymentMethod", "paymentReference"]}
        toolbar
        empty={t("expenses.claimsEmpty")}
        hrefOf={(id) => `/expenses/claims/${id}`}
        onOpen={(claimId) =>
          void navigate({
            to: "/expenses/claims/$claimId",
            params: { claimId },
            state: openedFrom({ expensesList: "claims" }),
          })
        }
        onRowsShown={onRowsShown}
        ownColumns={[
          { name: "expenses", label: t("expenses.column.expenses"), before: "submitted" },
          { name: "waitingFor", label: t("claim.waitingFor"), before: "total" },
        ]}
        cells={{
          expenses: (id) => <span className="tabular-nums">{rows.get(id)?.expenses.length}</span>,
          waitingFor: (id) => waitCell(rows.get(id), holders),
        }}
      />
    </>
  );
}

function waitCell(
  claim: ExpenseClaimPartsFragment | undefined,
  { people, namesReady }: PayPeopleRead,
) {
  const holder = people.get(claim?.approvalHolder?.employeeId ?? "");
  const wait = claim && claimWait(claim, namesReady ? personName(holder) : null);
  return (
    wait && (
      <div>
        <span className="block">{wait.who}</span>
        <span className="block text-xs text-muted-foreground">{wait.when}</span>
      </div>
    )
  );
}
