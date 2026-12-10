import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
  FieldError,
  Label,
} from "@getbroccoli/web-sdk/ui";

import { PickerButton } from "@/features/records";
import { t } from "@/i18n";

import type { ListField } from "../listField";

type Props = {
  id: string;
  field: ListField;
  value: unknown;
  /** The page action's refusal of this field's value, which it shows and which marks the field invalid. */
  error?: string;
  disabled: boolean;
  onChange: (value: string | null) => void;
};

/** A choice field: the field's options in a menu, with one that empties it unless it is required. */
export function ChoiceInput({ id, field, value, error, disabled, onChange }: Props) {
  const current = typeof value === "string" && value !== "" ? value : null;
  const picked = field.options.find((option) => option.id === current);
  return (
    <div className="grid gap-1.5">
      <Label htmlFor={id}>{field.label}</Label>
      <DropdownMenu>
        <DropdownMenuTrigger
          render={
            <PickerButton
              id={id}
              label={field.label}
              shown={picked?.label ?? current ?? t("processes.form.none")}
              empty={!current}
              disabled={disabled}
              aria-invalid={error !== undefined}
              aria-describedby={error ? `${id}-error` : undefined}
            />
          }
        />
        <DropdownMenuContent align="start">
          <DropdownMenuRadioGroup
            value={current ?? ""}
            onValueChange={(next: string) => onChange(next === "" ? null : next)}
          >
            {field.options.map((option) => (
              <DropdownMenuRadioItem key={option.id} value={option.id} closeOnClick>
                {option.label}
              </DropdownMenuRadioItem>
            ))}
            {!field.required && (
              <>
                {field.options.length > 0 && <DropdownMenuSeparator />}
                <DropdownMenuRadioItem value="" closeOnClick>
                  {t("processes.form.none")}
                </DropdownMenuRadioItem>
              </>
            )}
          </DropdownMenuRadioGroup>
        </DropdownMenuContent>
      </DropdownMenu>
      <FieldError id={`${id}-error`} message={error} />
    </div>
  );
}
