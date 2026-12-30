import type { ExpenseCategoryPartsFragment } from "../__generated__/graphql";
import { t } from "../i18n";

import { SELECT_CLASS } from "./fieldStyles";

type Props = {
  id?: string;
  value: string;
  onChange: (categoryId: string) => void;
  categories: readonly ExpenseCategoryPartsFragment[];
  disabled?: boolean;
  "aria-label"?: string;
  "aria-invalid"?: true;
  "aria-describedby"?: string;
};

/** Picks a category employees can pick; a retired one stays shown while a line holds it. */
export function CategorySelect({ value, onChange, categories, ...rest }: Props) {
  const offered = categories.filter(({ id, active }) => active || id === value);
  return (
    <select
      {...rest}
      value={value}
      required
      onChange={(event) => onChange(event.target.value)}
      className={SELECT_CLASS}
    >
      <option value="" disabled>
        {t("expense.chooseCategory")}
      </option>
      {offered.map(({ id, name }) => (
        <option key={id} value={id}>
          {name}
        </option>
      ))}
    </select>
  );
}
