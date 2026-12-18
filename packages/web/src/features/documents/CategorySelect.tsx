import { FieldError, Label } from "@getbroccoli/web-sdk/ui";

import { t } from "@/i18n";

import type { DocumentCategoryChoice } from "./cache";

type Props = {
  /** The select's id, which its label and error name. */
  id: string;
  disabled?: boolean;
  value: string;
  categories: readonly DocumentCategoryChoice[];
  error: string | undefined;
  onChange: (key: string) => void;
};

/** A document category to choose, with its label and any refused-category sentence. */
export function CategorySelect({ id, disabled, value, categories, error, onChange }: Props) {
  return (
    <>
      <Label htmlFor={id}>{t("documents.add.category")}</Label>
      <select
        id={id}
        disabled={disabled}
        className="h-9 rounded-lg border border-input bg-background px-2 text-sm focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
        value={value}
        aria-invalid={Boolean(error)}
        aria-describedby={`${id}-error`}
        onChange={(event) => onChange(event.target.value)}
      >
        {categories.map((option) => (
          <option key={option.key} value={option.key}>
            {option.name}
          </option>
        ))}
      </select>
      <FieldError id={`${id}-error`} message={error} />
    </>
  );
}
