import { parseUuid } from "@getbroccoli/sdk";
import type { Orm } from "@getbroccoli/sdk/db";
import { moneyText } from "@getbroccoli/sdk/money";
import type {
  NotificationEmailContent,
  NotificationEmailTemplate,
} from "@getbroccoli/sdk/notifications";

import { expenseRepository } from "../db";
import { expenseNames } from "./expenseNames";
import { EXPENSE_RECORD_TYPE } from "./expenseRecordType";

/** What the send-back email says about one action. */
export interface SentBackEmailValues {
  reason: string;
  expenses: { name: string; total: string }[];
}

/** Emails an employee once when Finance sends their expenses back. */
export function expenseSentBackEmail(orm: Orm): NotificationEmailTemplate<SentBackEmailValues> {
  return {
    recordType: EXPENSE_RECORD_TYPE,
    readValues: async (_recipient, recordId) => {
      const id = parseUuid(recordId);
      const expenses = id ? await expenseRepository(orm).findSentBackWith(id) : [];
      const reason = expenses[0]?.decisionComment;
      if (!reason || expenses.length === 0) return null;
      const names = await expenseNames(orm, expenses);
      return {
        values: {
          reason,
          expenses: expenses.map((expense) => ({
            name: names.get(expense.id)!,
            total:
              expense.totalMinor === null
                ? ""
                : moneyText({ minor: expense.totalMinor, currency: expense.totalCurrency }),
          })),
        },
        senderName: null,
      };
    },
    render: renderExpenseSentBack,
  };
}

/** The send-back email, from values already read. */
export function renderExpenseSentBack({
  reason,
  expenses,
}: SentBackEmailValues): NotificationEmailContent {
  const one = expenses.length === 1;
  return {
    subject: one ? "An expense was sent back" : "Expenses were sent back",
    blocks: [
      { type: "paragraph", text: reason },
      ...expenses.map((expense) => ({
        type: "paragraph" as const,
        text: `${expense.name} · ${expense.total}`,
      })),
    ],
    action: {
      label: "Open expenses",
      path: "/expenses",
      hint: "Change the expense and claim it again.",
    },
    reason: "Finance sent an expense back",
  };
}
