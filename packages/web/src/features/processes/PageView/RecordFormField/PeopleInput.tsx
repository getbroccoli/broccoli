import { X } from "@phosphor-icons/react";
import {
  Button,
  FieldError,
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@getbroccoli/web-sdk/ui";
import { useState } from "react";

import { EmployeeSearch, type PersonOption, personName } from "@/features/employees";
import { t } from "@/i18n";
import { ChipFieldTrigger } from "@/lib/ChipFieldTrigger";

import { describedByOf } from "../describedByOf";
import { FieldLabel } from "../FieldLabel";
import type { ListField } from "../listField";
import { PersonChip } from "./PersonChip";

/** A person as a people field shows them: their photo, and their names when known. */
export type PersonShown = {
  firstName: string | null;
  lastName: string | null;
  avatarUrl: string | null;
};

type Props = {
  id: string;
  field: ListField;
  /** The people the record holds, in their order. */
  value: readonly string[];
  /** A person's name by id, or how their name reads while unknown. */
  shown: (id: string) => string;
  /** A person's photo and names by id, when the page knows them. */
  personOf: (id: string) => PersonShown | undefined;
  /** The page action's refusal of this field's value, which it shows and which marks the field invalid. */
  error?: string;
  /** A line under the field's label saying what to put in it. */
  hint?: string;
  /** A viewer without the record's update right keeps its people and cannot change them. */
  disabled: boolean;
  onChange: (value: readonly string[]) => void;
  /** A person this form picked, so the row shows their name before the page reads it again. */
  onPersonPicked: (person: PersonOption) => void;
};

/**
 * A people field: the record's people as chips, which open the people search to add one and
 * the same rows to take one off. A viewer who may not change the record reads the chips.
 */
export function PeopleInput({
  id,
  field,
  value,
  shown,
  personOf,
  error,
  hint,
  disabled,
  onChange,
  onPersonPicked,
}: Props) {
  const [open, setOpen] = useState(false);
  const nameOf = (personId: string) => {
    const person = personOf(personId);
    return person ? personName(person) : shown(personId);
  };
  if (disabled) {
    return (
      <div className="grid gap-1.5">
        <FieldLabel htmlFor={id} label={field.label} hint={hint} />
        <div
          id={id}
          role="group"
          aria-labelledby={`${id}-label`}
          aria-describedby={describedByOf(id, hint, error)}
          className="flex flex-wrap items-center gap-1.5"
        >
          {value.length ? (
            value.map((personId) => (
              <PersonChip key={personId} name={nameOf(personId)} person={personOf(personId)} />
            ))
          ) : (
            <span className="text-sm text-muted-foreground">{t("processes.form.none")}</span>
          )}
        </div>
        <FieldError id={`${id}-error`} message={error} />
      </div>
    );
  }
  return (
    <div className="grid gap-1.5">
      <FieldLabel htmlFor={id} label={field.label} hint={hint} />
      <div>
        <Popover open={open} onOpenChange={setOpen}>
          <PopoverTrigger
            render={
              <ChipFieldTrigger
                id={id}
                label={t("processes.form.editField", { field: field.label })}
                invalid={error !== undefined}
                describedBy={describedByOf(id, hint, error)}
              >
                {value.length ? (
                  value.map((personId) => (
                    <PersonChip
                      key={personId}
                      name={nameOf(personId)}
                      person={personOf(personId)}
                    />
                  ))
                ) : (
                  <span className="text-sm text-muted-foreground">
                    {t("processes.form.addPeople")}
                  </span>
                )}
              </ChipFieldTrigger>
            }
          />
          {/* Aligned to the trigger's end, and short enough to open below a field near the page's
              foot instead of over the page's actions; its list scrolls inside. */}
          <PopoverContent align="end" className="max-h-72 w-72 overflow-y-auto p-0">
            {value.length > 0 && (
              <ul className="max-h-48 overflow-y-auto border-b border-border p-1">
                {value.map((personId) => {
                  const name = nameOf(personId);
                  return (
                    <li key={personId} className="flex items-center gap-2 rounded-md px-2 py-1.5">
                      <PersonChip name={name} person={personOf(personId)} />
                      <Button
                        type="button"
                        variant="ghost"
                        size="icon"
                        aria-label={t("processes.form.removeMember", { name, field: field.label })}
                        className="ml-auto size-8"
                        onClick={() => onChange(value.filter((each) => each !== personId))}
                      >
                        <X aria-hidden />
                      </Button>
                    </li>
                  );
                })}
              </ul>
            )}
            <EmployeeSearch
              label={field.label}
              excludedIds={value}
              offersNone={false}
              onPick={(person) => {
                if (!person) return;
                onPersonPicked(person);
                onChange([...value, person.id]);
              }}
            />
          </PopoverContent>
        </Popover>
      </div>
      <FieldError id={`${id}-error`} message={error} />
    </div>
  );
}
