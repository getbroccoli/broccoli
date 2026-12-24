import {
  Button,
  FieldError,
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@getbroccoli/web-sdk/ui";
import { useState } from "react";

import { EmployeeSearch, type PersonOption } from "@/features/employees";
import { t } from "@/i18n";

import type { ListField } from "../listField";
import { describedByOf } from "../describedByOf";
import { FieldLabel } from "../FieldLabel";

type Props = {
  id: string;
  field: ListField;
  value: string | null;
  /** The page action's refusal of this field's value, which it shows and which marks the field invalid. */
  error?: string;
  /** A line under the field's label saying what to put in it. */
  hint?: string;
  shown: (id: string) => string;
  disabled: boolean;
  onPick: (person: PersonOption | null) => void;
};

/** A person field: the record's person, picked from the people search. */
export function PersonInput({ id, field, value, error, hint, shown, disabled, onPick }: Props) {
  const [open, setOpen] = useState(false);
  return (
    <div className="grid gap-1.5">
      <FieldLabel htmlFor={id} label={field.label} hint={hint} />
      <Popover open={open} onOpenChange={setOpen}>
        <PopoverTrigger
          render={
            <Button
              id={id}
              type="button"
              variant="outline"
              size="lg"
              className="justify-start"
              disabled={disabled}
              aria-invalid={error !== undefined}
              aria-describedby={describedByOf(id, hint, error)}
            >
              {value ? shown(value) : t("processes.form.none")}
            </Button>
          }
        />
        <PopoverContent align="start" className="w-72 p-0">
          <EmployeeSearch
            label={field.label}
            selectedId={value ?? ""}
            onPick={(person) => {
              onPick(person);
              setOpen(false);
            }}
          />
        </PopoverContent>
      </Popover>
      <FieldError id={`${id}-error`} message={error} />
    </div>
  );
}
