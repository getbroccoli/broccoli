import { useViewer } from "@getbroccoli/web-sdk/people";
import { Button } from "@getbroccoli/web-sdk/ui";
import { useState } from "react";

import type { ExpenseClaimPartsFragment } from "../__generated__/graphql";
import { canPayClaims } from "../financeAccess";
import { claimTitle } from "../expenseText";
import { t } from "../i18n";

import { SendBackDialog } from "../Management/SendBackDialog";
import { personName, usePayPeople } from "../Management/payPeople";
import { UndoPaidDialog } from "../Management/UndoPaidDialog";

/** Undo paid, or send approved expenses back, for someone who pays claims. */
export function FinanceClaimActions({ claim }: { claim: ExpenseClaimPartsFragment }) {
  const viewer = useViewer();
  const { people } = usePayPeople([claim.employeeId]);
  const [undoing, setUndoing] = useState(false);
  const [sending, setSending] = useState(false);
  if (!canPayClaims(viewer)) return null;
  const approved = claim.expenses.filter((expense) => expense.status === "APPROVED");
  const name = personName(people.get(claim.employeeId));

  return (
    <>
      {claim.status === "PAID" && (
        <Button type="button" variant="destructive" onClick={() => setUndoing(true)}>
          {t("management.undo")}
        </Button>
      )}
      {claim.status === "TO_PAY" && approved.length > 0 && (
        <Button type="button" variant="outline" onClick={() => setSending(true)}>
          {t("management.sendBack")}
        </Button>
      )}
      {undoing && (
        <UndoPaidDialog
          claimId={claim.id}
          title={claimTitle(claim)}
          employeeName={name}
          onClose={() => setUndoing(false)}
        />
      )}
      {sending && <SendBackDialog expenses={approved} onClose={() => setSending(false)} />}
    </>
  );
}
