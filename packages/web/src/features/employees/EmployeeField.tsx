import { Label, Popover, PopoverContent, PopoverTrigger } from "@getbroccoli/web-sdk/ui";
import { useId, useState } from "react";

import { PickerButton } from "@/features/records";
import { t } from "@/i18n";

import { EmployeeSearch } from "./EmployeePicker";
import { useEmployeeNames } from "./useEmployeeNames";

type Props = {
  label: string;
  /** Empty while nobody is chosen. */
  employeeId: string;
  onChange: (employeeId: string) => void;
};

/** A labelled field that must hold an employee. */
export function EmployeeField({ label, employeeId, onChange }: Props) {
  const id = useId();
  const [open, setOpen] = useState(false);
  const nameOf = useEmployeeNames(employeeId ? [employeeId] : []);
  return (
    <div className="flex flex-col gap-2">
      <Label htmlFor={id}>{label}</Label>
      <Popover open={open} onOpenChange={setOpen}>
        <PopoverTrigger
          render={
            <PickerButton
              id={id}
              label={label}
              shown={nameOf(employeeId) ?? t("people.employeeField.choose")}
              empty={!employeeId}
            />
          }
        />
        <PopoverContent align="start" className="w-72 p-0">
          <EmployeeSearch
            label={label}
            selectedId={employeeId || undefined}
            onPick={(person) => {
              if (person) onChange(person.id);
              setOpen(false);
            }}
          />
        </PopoverContent>
      </Popover>
    </div>
  );
}
