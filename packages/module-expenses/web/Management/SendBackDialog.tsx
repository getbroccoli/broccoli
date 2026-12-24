import { useCache, usePayloadMutation } from "@getbroccoli/web-sdk/data";
import { Input, Label } from "@getbroccoli/web-sdk/ui";
import { type FormEvent, useState } from "react";
import { toast } from "sonner";

import { type ExpenseRowPartsFragment, SendExpensesBackDocument } from "../__generated__/graphql";
import { forgetExpenseLists } from "../cache";
import { expenseName } from "../expenseText";
import { failureText } from "../failureText";
import { t } from "../i18n";
import { PaidAmount } from "../PaidAmount";
import { dialogActions, ManagementDialog } from "./actionDialog";

/** Sends the chosen approved expenses back. Their employees get one email each. */
export function SendBackDialog({
  expenses,
  onClose,
}: {
  expenses: readonly ExpenseRowPartsFragment[];
  onClose: () => void;
}) {
  const [picked, setPicked] = useState<ReadonlySet<string>>(
    () => new Set(expenses.length === 1 ? [expenses[0]!.id] : []),
  );
  const [reason, setReason] = useState("");
  const cache = useCache();
  const [send, { loading, error, payloadError }] = usePayloadMutation(SendExpensesBackDocument);
  const failure = failureText({ payloadError, error });
  const count = picked.size;

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    try {
      await send({ variables: { input: { expenseIds: [...picked], reason } } });
      forgetExpenseLists(cache);
      toast(t("management.sentBack"));
      onClose();
    } catch {
      // The dialog shows the failure.
    }
  };

  const title =
    count < 2
      ? t(count === 0 ? "management.sendBackTitleNone" : "management.sendBackTitleOne")
      : t("management.sendBackTitle", { count: String(count) });

  return (
    <ManagementDialog size="m" title={title} loading={loading} onClose={onClose} onSubmit={submit}>
      <ul className="flex flex-col gap-2 text-sm">
        {expenses.map((expense) => (
          <li key={expense.id}>
            <label className="flex items-center gap-2">
              <input
                type="checkbox"
                checked={picked.has(expense.id)}
                onChange={() => setPicked(toggle(picked, expense.id))}
              />
              <span className="flex-1">
                {expenseName({ ...expense, miles: expense.mileage?.miles ?? null })}
              </span>
              <span className="text-right tabular-nums">
                <PaidAmount expense={expense} />
              </span>
            </label>
          </li>
        ))}
      </ul>
      <div className="flex flex-col gap-2">
        <Label htmlFor="send-back-reason">{t("management.why")}</Label>
        <Input
          id="send-back-reason"
          value={reason}
          maxLength={500}
          required
          aria-describedby="send-back-hint"
          onChange={(event) => setReason(event.target.value)}
        />
        <p id="send-back-hint" className="text-xs text-muted-foreground">
          {t("management.sendBackHint")}
        </p>
      </div>
      {dialogActions({
        failure,
        onClose,
        loading,
        disabled: loading || count === 0 || reason.trim() === "",
        label: t("management.sendBack"),
        destructive: true,
      })}
    </ManagementDialog>
  );
}

function toggle(picked: ReadonlySet<string>, id: string): ReadonlySet<string> {
  const next = new Set(picked);
  if (next.has(id)) next.delete(id);
  else next.add(id);
  return next;
}
