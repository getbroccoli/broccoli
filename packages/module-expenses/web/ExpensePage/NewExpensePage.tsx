import { usePayloadMutation } from "@getbroccoli/web-sdk/data";
import { useNavigate } from "@getbroccoli/web-sdk/router";
import { companyToday } from "@getbroccoli/web-sdk/terms";
import { toast } from "sonner";

import { CreateExpenseDocument, MyExpensesDocument } from "../__generated__/graphql";
import { saveFailureText } from "../expenseText";
import { t } from "../i18n";

import { ExpenseEditor } from "./ExpenseEditor";
import { ExpenseLayout } from "./ExpenseLayout";
import { inputOf, newValues } from "./expenseValues";

/** Records an expense by hand; its receipt attaches once it is saved. */
export function NewExpensePage() {
  const navigate = useNavigate();
  const [create, { loading, error, payloadError }] = usePayloadMutation(CreateExpenseDocument, {
    refetch: [MyExpensesDocument],
  });

  return (
    <ExpenseLayout
      title={t("expense.new")}
      attachments={
        <p className="rounded-xl border border-dashed border-border px-4 py-10 text-center text-sm text-muted-foreground">
          {t("expense.attachments.later")}
        </p>
      }
    >
      <ExpenseEditor
        initial={newValues(companyToday())}
        locked={false}
        saving={loading}
        failure={saveFailureText(payloadError) ?? error?.message}
        onSave={async (values) => {
          try {
            const { expense } = await create({ variables: { input: inputOf(values) } });
            toast(t("expense.saved"));
            if (expense) {
              void navigate({
                to: "/expenses/$expenseId",
                params: { expenseId: expense.id },
                replace: true,
              });
            }
          } catch {
            // The form shows the failure.
          }
        }}
      />
    </ExpenseLayout>
  );
}
