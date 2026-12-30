import { AppRecordList } from "@getbroccoli/web-sdk/records";
import { useNavigate } from "@getbroccoli/web-sdk/router";

import { ExpenseStatusPill } from "../ExpenseStatusPill";
import { t } from "../i18n";
import { openedFrom } from "../listOrigin";
import { useExpenseRows } from "../listRows";
import { PaidAmount } from "../PaidAmount";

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
          total: (id) => {
            const row = rows.get(id);
            return row && <PaidAmount expense={row} />;
          },
        }}
      />
    </>
  );
}
