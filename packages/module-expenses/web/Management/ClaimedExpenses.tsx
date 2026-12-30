import { formatMoneyValue } from "@getbroccoli/web-sdk/format";
import { AppRecordList } from "@getbroccoli/web-sdk/records";
import { useNavigate } from "@getbroccoli/web-sdk/router";

import type { ExpenseRowPartsFragment } from "../__generated__/graphql";
import { ExpenseStatusPill } from "../ExpenseStatusPill";
import { t } from "../i18n";
import { openedFrom } from "../listOrigin";
import { useExpenseRows } from "../listRows";

/** Everyone's claimed expenses, newest first; one that was never claimed stays its owner's. */
export function ClaimedExpenses() {
  const navigate = useNavigate();
  const { rows, onRowsShown, notice } = useExpenseRows();

  return (
    <>
      {notice}
      <AppRecordList
        list={{ moduleId: "expenses", path: "/expenses/everyones" }}
        recordType="expenses.Expense"
        filter={[{ field: "status", in: ["submitted", "approved", "rejected"] }]}
        order={{ field: "date", direction: "DESC" }}
        columns={["expense", "employee", "date", "category", "claim", "status", "total"]}
        optionalColumns={["kind", "created"]}
        toolbar
        empty={t("management.emptyExpenses")}
        hrefOf={(id) => `/expenses/${id}`}
        onOpen={(expenseId) =>
          void navigate({
            to: "/expenses/$expenseId",
            params: { expenseId },
            state: openedFrom({ expensesList: "everyones-expenses" }),
          })
        }
        onRowsShown={onRowsShown}
        cells={{
          status: (id) => {
            const row = rows.get(id);
            return row && <ExpenseStatusPill {...row} inList />;
          },
          total: (id) => totalCell(rows.get(id)),
        }}
      />
    </>
  );
}

/** The expense's own total, which the list sorts and exports, with what it pays under it when a limit cut it. */
function totalCell(row: ExpenseRowPartsFragment | undefined) {
  if (!row?.total) return null;
  return (
    <div>
      {formatMoneyValue(row.total)}
      {row.pays && (
        <span className="block text-xs whitespace-nowrap text-muted-foreground">
          {t("management.pays", { amount: formatMoneyValue(row.pays) })}
        </span>
      )}
    </div>
  );
}
