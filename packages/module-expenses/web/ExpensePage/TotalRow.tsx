import { Input } from "@getbroccoli/web-sdk/ui";
import type { ReactNode } from "react";

import type { ExpenseCategoryPartsFragment } from "../__generated__/graphql";
import { useFieldProblem } from "../fieldProblem";
import { t } from "../i18n";

import { type ExpenseValues, type LineValues, NEW_LINE } from "./expenseValues";
import { Mark, Note } from "./ReceiptMark";
import { ForeignButton } from "./ForeignButton";
import { Row } from "./Row";
import { SplitButton } from "./SplitButton";

type Props = {
  values: ExpenseValues;
  /** The expense's only line. */
  line: LineValues;
  onChange: (values: ExpenseValues) => void;
  categories: readonly ExpenseCategoryPartsFragment[];
  currency: string;
  disabled: boolean;
  fromReceipt: string | null;
  /** The warning that the receipt has another total. */
  mismatch: ReactNode;
};

/** What an unsplit expense in the company's currency cost, with the ways to split or convert it. */
export function TotalRow({
  values,
  line,
  onChange,
  categories,
  currency,
  disabled,
  fromReceipt,
  mismatch,
}: Props) {
  const problem = useFieldProblem()("lines.0.amount");
  return (
    <Row id="expense-total" label={t("expense.total")} field="TOTAL">
      <Input
        id="expense-total"
        inputMode="decimal"
        required
        value={line.amount}
        onChange={(event) =>
          onChange({ ...values, lines: [{ ...line, amount: event.target.value }] })
        }
        disabled={disabled}
        {...problem.input}
      />
      {problem.note}
      <Mark text={fromReceipt} />
      <Note text={paysUpToLimit(line, categories) ? t("expense.totalHint") : null} />
      {mismatch}
      {!disabled && (
        <div className="flex flex-wrap gap-2">
          <SplitButton
            onClick={() => onChange({ ...values, split: true, lines: [line, NEW_LINE] })}
          />
          <ForeignButton values={values} currency={currency} onChange={onChange} />
        </div>
      )}
    </Row>
  );
}

function paysUpToLimit(
  line: LineValues,
  categories: readonly ExpenseCategoryPartsFragment[],
): boolean {
  const category = categories.find(({ id }) => id === line.categoryId);
  return category?.limit?.action === "PAY_UP_TO_LIMIT";
}
