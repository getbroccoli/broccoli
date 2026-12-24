import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
  FieldError,
} from "@getbroccoli/web-sdk/ui";

import { PickerButton } from "@/features/records";
import { t } from "@/i18n";

import { describedByOf } from "../describedByOf";
import { FieldLabel } from "../FieldLabel";
import type { ListField } from "../listField";
import { ToneLabel } from "../ToneLabel";

type Props = {
  id: string;
  field: ListField;
  value: unknown;
  /** The page action's refusal of this field's value, which it shows and which marks the field invalid. */
  error?: string;
  /** A line under the field's label saying what to put in it. */
  hint?: string;
  disabled: boolean;
  onChange: (value: string | null) => void;
};

/** A choice field: the field's options in a menu, each after a dot in its tone's colour, with one that empties it unless it is required. */
export function ChoiceInput({ id, field, value, error, hint, disabled, onChange }: Props) {
  const current = typeof value === "string" && value !== "" ? value : null;
  const picked = field.options.find((option) => option.id === current);
  // A required choice asks for one; an optional one says it may be left empty.
  const emptyText = t(field.required ? "processes.form.choose" : "processes.form.none");
  return (
    <div className="grid gap-1.5">
      <FieldLabel htmlFor={id} label={field.label} hint={hint} />
      <DropdownMenu>
        <DropdownMenuTrigger
          render={
            <PickerButton
              id={id}
              label={field.label}
              shown={
                picked ? (
                  <ToneLabel label={picked.label} tone={picked.tone} />
                ) : (
                  (current ?? emptyText)
                )
              }
              shownLabel={picked?.label ?? current ?? emptyText}
              empty={!current}
              disabled={disabled}
              aria-invalid={error !== undefined}
              aria-describedby={describedByOf(id, hint, error)}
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
                <ToneLabel label={option.label} tone={option.tone} />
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
