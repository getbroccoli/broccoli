import { useState } from "react";
import { Input } from "@getbroccoli/web-sdk/ui";

import type { ExpenseCategoryPartsFragment } from "../__generated__/graphql";
import { useFieldProblem } from "../fieldProblem";
import { t } from "../i18n";

import type { ExpenseValues } from "./expenseValues";
import { Row } from "./Row";

type Props = {
  values: ExpenseValues;
  categories: readonly ExpenseCategoryPartsFragment[];
  disabled: boolean;
  onChange: (values: ExpenseValues) => void;
};

/** How many people the expense covers. Shown for a limit per person, or once a count is set. */
export function PeopleRow({ values, categories, disabled, onChange }: Props) {
  const hasCount = values.people !== "1";
  const problem = useFieldProblem()("people");
  const [wasCounted, setWasCounted] = useState(hasCount);
  const perPerson = values.lines.some(({ categoryId }) =>
    categories.some(({ id, limit }) => id === categoryId && limit?.basis === "PER_PERSON"),
  );
  // Stays once shown, as retyping 4 as 12 passes through 1.
  if (hasCount && !wasCounted) setWasCounted(true);
  if (!perPerson && !hasCount && !wasCounted) return null;
  return (
    <Row id="expense-people" label={t("expense.people")}>
      <Input
        id="expense-people"
        type="number"
        min={1}
        max={1000}
        step={1}
        required
        value={values.people}
        onChange={(event) => onChange({ ...values, people: event.target.value })}
        disabled={disabled}
        {...problem.input}
      />
      {problem.note}
    </Row>
  );
}
