import {
  Button,
  CalendarDayPicker,
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@getbroccoli/web-sdk/ui";
import { useState } from "react";

import { EmployeeSearch } from "@/features/employees";
import { t } from "@/i18n";

import type { ListField } from "../../listField";
import type { FormValue } from "../../RecordFormField";
import { ChoiceMenu } from "./ChoiceMenu";
import { FieldChoices } from "./FieldChoices";
import { LinkMenu } from "./LinkMenu";

type Props = {
  field: ListField;
  disabled: boolean;
  onSet: (value: FormValue) => void;
};

/** The widest default; the calendar and the people search size themselves. */
const POPOVER_CLASS_OF: Partial<Record<ListField["kind"], string>> = {
  PERSON: "w-72 p-0",
  DATE: "w-auto p-0",
};

/**
 * "Set <field>", whose values open with it and take one click: a choice's options, a person's
 * search, a day's calendar or a linked record's search. A flag keeps its two buttons; any other
 * kind keeps its form field.
 */
export function SetFieldMenu({ field, disabled, onSet }: Props) {
  const [open, setOpen] = useState(false);
  const choose = (value: FormValue) => {
    setOpen(false);
    onSet(value);
  };
  if (field.kind === "CHOICE") {
    return <ChoiceMenu field={field} disabled={disabled} onSet={choose} />;
  }
  if (field.kind === "LINK") {
    return <LinkMenu field={field} disabled={disabled} onSet={choose} />;
  }
  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger
        disabled={disabled}
        render={<Button type="button" variant="outline" size="sm" />}
      >
        {t("processes.list.bulkSet.set", { field: field.label })}
      </PopoverTrigger>
      <PopoverContent align="start" className={POPOVER_CLASS_OF[field.kind] ?? "w-64"}>
        {field.kind === "PERSON" && (
          <EmployeeSearch label={field.label} onPick={(person) => choose(person?.id ?? null)} />
        )}
        {field.kind === "DATE" && (
          <CalendarDayPicker value="" onPick={(day) => day && choose(day)} autoFocus />
        )}
        {field.kind !== "PERSON" && field.kind !== "DATE" && (
          <FieldChoices field={field} onSet={choose} />
        )}
      </PopoverContent>
    </Popover>
  );
}
