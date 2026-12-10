import { X } from "@phosphor-icons/react";
import { Avatar } from "@getbroccoli/web-sdk/people";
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

import { describedByOf } from "../describedByOf";
import { FieldLabel } from "../FieldLabel";
import type { ListField } from "../listField";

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

/** A people field: the record's people as avatar rows, added through the people search and removed one by one. */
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
  return (
    <div className="grid gap-1.5">
      <FieldLabel htmlFor={id} label={field.label} hint={hint} />
      <div
        id={id}
        role="group"
        aria-labelledby={`${id}-label`}
        aria-invalid={error !== undefined}
        aria-describedby={describedByOf(id, hint, error)}
        className="grid gap-1"
      >
        {value.length === 0 ? (
          <span className="text-sm text-muted-foreground">{t("processes.form.none")}</span>
        ) : (
          <ul className="grid gap-1">
            {value.map((personId) => {
              const person = personOf(personId);
              const name = person ? personName(person) : shown(personId);
              return (
                <li key={personId} className="flex min-h-11 items-center gap-2 md:min-h-8">
                  {person && (
                    <Avatar
                      url={person.avatarUrl}
                      firstName={person.firstName ?? ""}
                      lastName={person.lastName ?? ""}
                      className="size-6"
                    />
                  )}
                  <span className="truncate">{name}</span>
                  {!disabled && (
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon"
                      aria-label={t("processes.form.removeMember", { name, field: field.label })}
                      className="ml-auto size-11 md:size-8"
                      onClick={() => onChange(value.filter((each) => each !== personId))}
                    >
                      <X aria-hidden />
                    </Button>
                  )}
                </li>
              );
            })}
          </ul>
        )}
        {!disabled && (
          <Popover open={open} onOpenChange={setOpen}>
            <PopoverTrigger
              render={
                <Button
                  type="button"
                  variant="outline"
                  size="lg"
                  className="min-h-11 w-fit md:min-h-9"
                  aria-label={t("processes.form.addToField", { field: field.label })}
                >
                  {t("processes.form.add")}
                </Button>
              }
            />
            <PopoverContent align="start" className="w-72 p-0">
              <EmployeeSearch
                label={field.label}
                excludedIds={value}
                selectedId=""
                onPick={(person) => {
                  if (person) {
                    onPersonPicked(person);
                    onChange([...value, person.id]);
                  }
                  setOpen(false);
                }}
              />
            </PopoverContent>
          </Popover>
        )}
      </div>
      <FieldError id={`${id}-error`} message={error} />
    </div>
  );
}
