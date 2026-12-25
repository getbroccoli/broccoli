import { Input } from "@getbroccoli/web-sdk/ui";

import type { ExpenseCategoryPartsFragment } from "../__generated__/graphql";
import { t } from "../i18n";

import type { ExpenseValues } from "./expenseValues";
import { Row } from "./Row";

type Props = {
  values: ExpenseValues;
  /** The saved values: a saved count keeps the field on screen while it is retyped. */
  baseline: ExpenseValues;
  categories: readonly ExpenseCategoryPartsFragment[];
  disabled: boolean;
  onChange: (values: ExpenseValues) => void;
};

/** How many people the expense covers. Shown for a limit per person, or while a count is set. */
export function PeopleRow({ values, baseline, categories, disabled, onChange }: Props) {
  const perPerson = values.lines.some(({ categoryId }) =>
    categories.some(({ id, limit }) => id === categoryId && limit?.basis === "PER_PERSON"),
  );
  if (!perPerson && values.people === "1" && baseline.people === "1") return null;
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
      />
    </Row>
  );
}
