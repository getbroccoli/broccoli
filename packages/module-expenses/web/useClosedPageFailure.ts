import { useNavigate } from "@getbroccoli/web-sdk/router";
import { useEffect, useRef } from "react";
import { toast } from "sonner";

import type { ExpensePartsFragment } from "./__generated__/graphql";
import { expenseName } from "./expenseText";
import { caughtFailureText } from "./failureText";
import { t } from "./i18n";

/** Tells the person an expense's save failed after they left its page, with the way back to it. */
export function useClosedPageFailure(expense: ExpensePartsFragment): (error: unknown) => void {
  const navigate = useNavigate();
  const closed = useRef(false);
  useEffect(() => {
    closed.current = false;
    return () => {
      closed.current = true;
    };
  }, []);
  return (error) => {
    if (!closed.current) return;
    const message = caughtFailureText(error);
    toast(t("expense.changeLost", { name: expenseName(expense), message }), {
      action: {
        label: t("expense.openAgain"),
        onClick: () =>
          void navigate({ to: "/expenses/$expenseId", params: { expenseId: expense.id } }),
      },
    });
  };
}
