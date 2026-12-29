import { Button } from "@getbroccoli/web-sdk/ui";

import { t } from "../i18n";

import type { ExpenseValues } from "./expenseValues";
import { startForeign } from "./ForeignSpend";

/** Turns the amount into one paid in another currency. */
export function ForeignButton({
  values,
  currency,
  onChange,
}: {
  values: ExpenseValues;
  currency: string;
  onChange: (values: ExpenseValues) => void;
}) {
  return (
    <Button
      type="button"
      variant="outline"
      size="sm"
      className="w-fit"
      onClick={() => onChange(startForeign(values, currency))}
    >
      {t("expense.foreign.start")}
    </Button>
  );
}
