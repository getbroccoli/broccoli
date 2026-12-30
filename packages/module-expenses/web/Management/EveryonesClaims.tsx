import { AppRecordList, useRecordExports } from "@getbroccoli/web-sdk/records";
import { useNavigate } from "@getbroccoli/web-sdk/router";
import { Button, StatusPill } from "@getbroccoli/web-sdk/ui";
import { useState } from "react";

import type { ExpenseClaimPartsFragment } from "../__generated__/graphql";
import { claimTitle, subtotalsText } from "../expenseText";
import { t } from "../i18n";
import { openedFrom } from "../listOrigin";
import { stillPicked, useClaimRows } from "../listRows";
import { ownClaimNote } from "../ownClaimText";
import { paidSummary } from "../payText";
import { WarningChips } from "../WarningChips";

import { MarkPaidDialog } from "./MarkPaidDialog";
import { payerNames, type PayPerson, personName, usePayPeople } from "./payPeople";
import { UndoPaidDialog } from "./UndoPaidDialog";

type Row = ExpenseClaimPartsFragment;

const CLAIM_RECORD_TYPE = "expenses.Claim";

/** Everyone's claims, open on the ones to pay, so Finance can pay several at once. */
export function EveryonesClaims() {
  const navigate = useNavigate();
  const [ticked, setTicked] = useState<string[]>([]);
  // As picked when the dialog opened: paying them takes them out of the pick.
  const [paying, setPaying] = useState<Row[] | null>(null);
  const [undoing, setUndoing] = useState<Row | null>(null);
  const { rows, onRowsShown, notice } = useClaimRows(ticked);
  const { people, namesNotice } = usePayPeople(
    [...rows.values()].flatMap((row) => [row.employeeId, ...(row.paidByColleagueIds ?? [])]),
  );
  const { exportRecords, panel } = useRecordExports({
    recordType: CLAIM_RECORD_TYPE,
    words: { one: t("management.export.claim"), other: t("management.export.claimsWord") },
    readRecords: () => ({ filter: [] }),
  });
  const picked = stillPicked(ticked, rows, canPay);
  const pickedIds = picked.map(({ id }) => id);

  return (
    <>
      {notice ?? namesNotice}
      <AppRecordList
        list={{ moduleId: "expenses", path: "/expenses/everyones" }}
        recordType={CLAIM_RECORD_TYPE}
        columns={["title", "employee", "submitted", "status", "paid", "total"]}
        optionalColumns={["approver", "paidOn", "paymentMethod", "paymentReference"]}
        toolbar
        views={VIEWS}
        empty={t("management.emptyClaims")}
        hrefOf={(id) => `/expenses/claims/${id}`}
        onOpen={(claimId) =>
          void navigate({
            to: "/expenses/claims/$claimId",
            params: { claimId },
            state: openedFrom({ expensesList: "everyones-claims" }),
          })
        }
        onRowsShown={onRowsShown}
        ownColumns={OWN_COLUMNS}
        cells={{
          title: (id) => titleCell(rows.get(id), people),
          paidTo: (id) => paidToCell(people.get(rows.get(id)?.employeeId ?? "")),
          paid: (id) => paidCell(rows.get(id), setUndoing),
        }}
        selection={{
          ids: pickedIds,
          onChange: setTicked,
          canSelect: (id) => canPay(rows.get(id)),
        }}
        bulkActions={
          <>
            <span className="text-sm font-medium tabular-nums">
              {subtotalsText(picked.map(({ total }) => total))}
            </span>
            <Button size="sm" onClick={() => setPaying(picked)}>
              {t("management.markPaid")}
            </Button>
            {exportRecords && (
              <Button
                variant="outline"
                size="sm"
                onClick={() => exportRecords({ recordIds: pickedIds })}
              >
                {t("management.export.picked")}
              </Button>
            )}
          </>
        }
      />
      {panel}
      {paying && (
        <MarkPaidDialog
          claims={paying.map((row) => ({
            id: row.id,
            title: claimTitle(row),
            employeeName: personName(people.get(row.employeeId)),
            total: row.total,
            hasBank: people.get(row.employeeId)?.bank !== null,
          }))}
          onPaid={() => setTicked([])}
          onClose={() => setPaying(null)}
        />
      )}
      {undoing && (
        <UndoPaidDialog
          claimId={undoing.id}
          title={claimTitle(undoing)}
          employeeName={personName(people.get(undoing.employeeId))}
          onClose={() => setUndoing(null)}
        />
      )}
    </>
  );
}

const VIEWS = [
  {
    name: t("management.view.toPay"),
    columns: ["title", "approver", "submitted", "paidTo", "total"],
    filter: [{ field: "status", equals: "to_pay" }],
    group: "employee",
    empty: t("management.emptyToPay"),
  },
  { name: t("management.view.all") },
  {
    name: t("management.view.paid"),
    filter: [{ field: "status", equals: "paid" }],
    empty: t("management.emptyClaims"),
  },
];

const OWN_COLUMNS = [
  { name: "paidTo", label: t("management.column.paidTo") },
  {
    name: "paid",
    label: t("management.column.paid"),
    fields: ["paidOn", "paymentMethod", "paymentReference"],
  },
];

/** Whether the viewer can pay a claim; their own is a colleague's to pay. */
function canPay(row: Row | undefined): boolean {
  return row?.status === "TO_PAY" && !row.paidByColleagueIds;
}

function titleCell(row: Row | undefined, people: ReadonlyMap<string, PayPerson>) {
  if (!row) return null;
  // Text only: the row itself is one link to the claim, whose page links to the others.
  const sameReceipts = new Map(
    row.expenses.flatMap((expense) => expense.sameReceipts).map((same) => [same.claimId, same]),
  );
  return (
    <div className="flex max-w-full min-w-0 flex-col items-start gap-1">
      <span className="font-medium wrap-anywhere">{claimTitle(row)}</span>
      {row.paidByColleagueIds && (
        <span className="text-xs text-muted-foreground">
          {ownClaimNote(payerNames(row.paidByColleagueIds, people))}
        </span>
      )}
      <WarningChips warnings={[...sameReceipts.values()]} />
    </div>
  );
}

function paidToCell(person: PayPerson | undefined) {
  if (!person) return null;
  if (person.bank === undefined) {
    return <span className="text-muted-foreground">{t("management.hiddenBankDetails")}</span>;
  }
  return person.bank ? (
    <span className="tabular-nums">{person.bank}</span>
  ) : (
    <StatusPill tone="PENDING">{t("management.noBankDetails")}</StatusPill>
  );
}

function paidCell(row: Row | undefined, undo: (row: Row) => void) {
  if (!row?.paidOn || !row.paymentMethod) return null;
  return (
    <span className="flex items-center gap-2">
      {paidSummary(row.paidOn, row.paymentMethod, row.paymentReference)}
      {row.canUndoFromList && (
        <Button
          variant="link"
          size="sm"
          className="h-auto p-0"
          onClick={(event) => {
            event.stopPropagation();
            undo(row);
          }}
        >
          {t("management.undo")}
        </Button>
      )}
    </span>
  );
}
