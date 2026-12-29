import { PersonLine } from "@getbroccoli/web-sdk/people";
import { useQuery } from "@getbroccoli/web-sdk/data";
import { formatMoneyValue } from "@getbroccoli/web-sdk/format";
import { useNavigate } from "@getbroccoli/web-sdk/router";
import {
  BulkBar,
  Button,
  DataTable,
  type DataTableColumn,
  type DataTableGroup,
  StatusPill,
} from "@getbroccoli/web-sdk/ui";
import { useState } from "react";

import { ExpenseClaimsDocument, type ExpenseClaimPartsFragment } from "../__generated__/graphql";
import { claimColumn, ClaimLink } from "../ExpensePage/ClaimLink";
import { claimTitle, submittedDay, subtotalsText } from "../expenseText";
import { t } from "../i18n";
import type { ClaimFilterSearch, ManagementSearch } from "../managementSearch";
import { ownClaimNote } from "../ownClaimText";
import { claimCountLabel, cursorPager, loadFailedNotice } from "../tableNotes";
import { SameReceiptChips } from "../SameReceiptChips";
import { useFirstPageWhenEmpty } from "../useFirstPageWhenEmpty";

import { claimQueryOf } from "./claimFilters";
import { ClaimEmpty } from "./ClaimEmpty";
import { ClaimExportMenu } from "./ClaimExportMenu";
import { ClaimToolbar } from "./ClaimToolbar";
import { MarkPaidDialog } from "./MarkPaidDialog";
import { payerNames, type PayPerson, personName, toPayGroupLabel, usePayPeople } from "./payPeople";
import { useClaimExports } from "./useClaimExports";

type Row = ExpenseClaimPartsFragment;

const SORT = { key: "submitted", direction: "desc" } as const;

type Props = {
  search: ManagementSearch;
  toPayCount: string | undefined;
  onView: (view: "to_pay" | "all" | "paid") => void;
  onSearch: (filters: ClaimFilterSearch) => void;
  onAfter: (after: string | undefined) => void;
};

/** Claims waiting to be paid, grouped by the person, so Finance can mark several paid. */
export function ToPayTable({ search, toPayCount, onView, onSearch, onAfter }: Props) {
  const navigate = useNavigate();
  const { data, loading, error, refetch } = useQuery(ExpenseClaimsDocument, {
    variables: { ...claimQueryOf(search, "to_pay"), after: search.after },
  });
  const rows = data?.expenseClaims.edges.map(({ node }) => node);
  const { people, namesReady, namesNotice } = usePayPeople(
    (rows ?? []).flatMap((row) => [
      row.employeeId,
      row.approvedByEmployeeId,
      ...(row.paidByColleagueIds ?? []),
    ]),
  );
  useFirstPageWhenEmpty(rows, search.after);
  const pager = cursorPager(data?.expenseClaims.pageInfo, search.after, onAfter);
  const [collapsed, setCollapsed] = useState<ReadonlySet<string>>(new Set());
  const [selected, setSelected] = useState<ReadonlySet<string>>(new Set());
  const [paying, setPaying] = useState(false);
  const { menuItems, exportRecords, panel } = useClaimExports(search, "to_pay");
  const picked = (rows ?? []).filter((row) => selected.has(row.id));
  const groups = rows && groupsOf(rows, people, namesReady, collapsed, setCollapsed);
  // Names are the only employee label at phone width, so wait instead of painting a placeholder.
  const waitingForNames = Boolean(rows?.length) && !groups;

  return (
    <>
      <DataTable
        tableId="expenses-to-pay"
        columns={columns(people)}
        rows={waitingForNames ? undefined : rows}
        groups={groups}
        getRowId={({ id }) => id}
        sort={SORT}
        onSortChange={() => undefined}
        isLoading={loading || waitingForNames}
        toolbar={(actions) => (
          <ClaimToolbar
            search={search}
            view="to_pay"
            toPayCount={toPayCount}
            onView={onView}
            onSearch={onSearch}
            actions={actions}
          />
        )}
        toolbarEnd={<ClaimExportMenu search={search} view="to_pay" otherFormats={menuItems} />}
        selection={{
          // A tick on a claim that is no longer listed does not count.
          selectedIds: new Set(picked.map(({ id }) => id)),
          onChange: setSelected,
          rowLabel: (row) => claimTitle(row),
          canSelect: ({ paidByColleagueIds }) => !paidByColleagueIds,
        }}
        bulkBar={
          <BulkBar
            count={picked.length}
            onClear={() => setSelected(new Set())}
            actions={
              <>
                <span className="text-sm font-medium tabular-nums">
                  {subtotalsText(picked.map(({ total }) => total))}
                </span>
                <Button type="button" size="sm" onClick={() => setPaying(true)}>
                  {t("management.markPaid")}
                </Button>
                {exportRecords && (
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={() => exportRecords({ recordIds: picked.map(({ id }) => id) })}
                  >
                    {t("management.export.picked")}
                  </Button>
                )}
              </>
            }
          />
        }
        onRowClick={(row) =>
          void navigate({ to: "/expenses/claims/$claimId", params: { claimId: row.id } })
        }
        emptyState={
          <ClaimEmpty
            search={search}
            idle={t("management.emptyToPay")}
            onClear={() => onSearch({})}
          />
        }
        notice={loadFailedNotice(error, refetch) ?? namesNotice}
        summary={claimCountLabel(rows, pager)}
        pager={pager}
      />
      {panel}
      {paying && (
        <MarkPaidDialog
          claims={picked.map((row) => ({
            id: row.id,
            title: claimTitle(row),
            employeeName: personName(people.get(row.employeeId)),
            total: row.total,
            hasBank: people.get(row.employeeId)?.bank !== null,
          }))}
          onPaid={() => setSelected(new Set())}
          onClose={() => setPaying(false)}
        />
      )}
    </>
  );
}

function columns(people: Map<string, PayPerson>): DataTableColumn<Row>[] {
  return [
    {
      ...claimColumn<Row>(),
      cell: (row) => (
        <>
          <ClaimLink claim={row} inRow />
          {row.paidByColleagueIds && (
            <p className="text-xs text-muted-foreground">
              {ownClaimNote(payerNames(row.paidByColleagueIds, people))}
            </p>
          )}
          <SameReceiptChips
            sameReceipts={row.expenses.flatMap(({ sameReceipts }) => sameReceipts)}
          />
        </>
      ),
    },
    {
      id: "approved",
      header: t("management.column.approvedBy"),
      className: "max-sm:hidden",
      cell: (row) => <PersonLine person={people.get(row.approvedByEmployeeId ?? "")} />,
    },
    {
      id: "submitted",
      header: t("expenses.column.submitted"),
      className: "max-sm:hidden",
      cell: (row) => submittedDay(row.submittedAt),
    },
    {
      id: "paidTo",
      header: t("management.column.paidTo"),
      className: "max-sm:hidden",
      cell: (row) => {
        const person = people.get(row.employeeId);
        if (!person) return null;
        if (person.bank === undefined) {
          return <span className="text-muted-foreground">{t("management.hiddenBankDetails")}</span>;
        }
        return person.bank ? (
          <span className="tabular-nums">{person.bank}</span>
        ) : (
          <StatusPill tone="PENDING">{t("management.noBankDetails")}</StatusPill>
        );
      },
    },
    {
      id: "total",
      header: t("expenses.column.total"),
      className: "text-right tabular-nums",
      cell: (row) => formatMoneyValue(row.total),
    },
  ];
}

function groupsOf(
  rows: readonly Row[],
  people: Map<string, PayPerson>,
  namesReady: boolean,
  collapsed: ReadonlySet<string>,
  setCollapsed: (next: ReadonlySet<string>) => void,
): DataTableGroup<Row>[] | undefined {
  if (!namesReady) return undefined;
  const byEmployee = new Map<string, Row[]>();
  for (const row of rows) {
    const list = byEmployee.get(row.employeeId) ?? [];
    list.push(row);
    byEmployee.set(row.employeeId, list);
  }
  return [...byEmployee].map(([employeeId, groupRows]) => ({
    id: employeeId,
    label: toPayGroupLabel(people.get(employeeId), namesReady) || t("management.column.employee"),
    count: groupRows.length,
    rows: groupRows,
    isCollapsed: collapsed.has(employeeId),
    onToggle: () => setCollapsed(toggle(collapsed, employeeId)),
  }));
}

function toggle(collapsed: ReadonlySet<string>, id: string): ReadonlySet<string> {
  const next = new Set(collapsed);
  if (next.has(id)) next.delete(id);
  else next.add(id);
  return next;
}
