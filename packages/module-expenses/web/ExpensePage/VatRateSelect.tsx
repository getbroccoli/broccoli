import type { ExpenseVatRate } from "../__generated__/graphql";
import { t } from "../i18n";

import { SELECT_CLASS } from "./fieldStyles";

const RATES: readonly ExpenseVatRate[] = ["STANDARD_20", "REDUCED_5", "ZERO_RATED", "NO_VAT"];

type Props = {
  id?: string;
  value: ExpenseVatRate;
  onChange: (rate: ExpenseVatRate) => void;
  disabled?: boolean;
  "aria-label"?: string;
};

/** Picks a line's UK VAT rate. */
export function VatRateSelect({ value, onChange, ...rest }: Props) {
  return (
    <select
      {...rest}
      value={value}
      onChange={(event) => onChange(event.target.value as ExpenseVatRate)}
      className={SELECT_CLASS}
    >
      {RATES.map((rate) => (
        <option key={rate} value={rate}>
          {t(`expense.vatRate.${rate}`)}
        </option>
      ))}
    </select>
  );
}
