import { Input } from "@getbroccoli/web-sdk/ui";

import type { ExpenseCategoryPartsFragment } from "../__generated__/graphql";
import { useFieldProblem } from "../fieldProblem";
import { t } from "../i18n";

import { CategorySelect } from "./CategorySelect";
import type { LineValues } from "./expenseValues";
import { LineCell } from "./LineCell";
import { VatRateSelect } from "./VatRateSelect";

type Props = {
  line: LineValues;
  position: number;
  onChange: (change: Partial<LineValues>) => void;
  categories: readonly ExpenseCategoryPartsFragment[];
  disabled: boolean;
  showVat?: boolean;
};

/** One line's category, description, amount and VAT rate. */
export function LineFields({
  line,
  position,
  onChange,
  categories,
  disabled,
  showVat = true,
}: Props) {
  const label = (field: string) => t("expense.line.label", { position: String(position), field });
  const problemOf = useFieldProblem();
  const category = problemOf(`lines.${position - 1}.category`);
  const amount = problemOf(`lines.${position - 1}.amount`);
  return (
    <>
      <LineCell caption={t("expense.category")} wide>
        <CategorySelect
          aria-label={label(t("expense.category"))}
          value={line.categoryId}
          onChange={(categoryId) => onChange({ categoryId })}
          categories={categories}
          disabled={disabled}
          {...category.input}
        />
        {category.note}
      </LineCell>
      <LineCell caption={t("expense.line.description")} wide>
        <Input
          aria-label={label(t("expense.line.description"))}
          value={line.description}
          maxLength={200}
          onChange={(event) => onChange({ description: event.target.value })}
          disabled={disabled}
        />
      </LineCell>
      <LineCell caption={t("expense.line.amount")}>
        <Input
          aria-label={label(t("expense.line.amount"))}
          inputMode="decimal"
          required
          value={line.amount}
          onChange={(event) => onChange({ amount: event.target.value })}
          className="text-right tabular-nums"
          disabled={disabled}
          {...amount.input}
        />
        {amount.note}
      </LineCell>
      {showVat && (
        <LineCell caption={t("expense.vat")}>
          <VatRateSelect
            aria-label={label(t("expense.vat"))}
            value={line.vatRate}
            onChange={(vatRate) => onChange({ vatRate })}
            disabled={disabled}
          />
        </LineCell>
      )}
    </>
  );
}
