import { Button, Popover, PopoverContent, PopoverTrigger } from "@getbroccoli/web-sdk/ui";
import { useState } from "react";

import { EmployeeSearch, type PersonOption } from "@/features/employees";
import { t } from "@/i18n";

import type { ListField } from "../listField";

type Props = {
  id: string;
  field: ListField;
  value: string | null;
  shown: (id: string) => string;
  disabled: boolean;
  onPick: (person: PersonOption | null) => void;
};

/** A person field: the record's person, picked from the people search. */
export function PersonInput({ id, field, value, shown, disabled, onPick }: Props) {
  const [open, setOpen] = useState(false);
  return (
    <div className="grid gap-1.5">
      <label htmlFor={id} className="text-sm text-muted-foreground">
        {field.label}
      </label>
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
    </div>
  );
}
