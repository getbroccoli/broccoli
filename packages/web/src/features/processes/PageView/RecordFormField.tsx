import {
  Button,
  Checkbox,
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
  Input,
  Label,
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@broccoli/web-sdk/ui";
import { MarkdownField } from "@broccoli/web-sdk/markdown";
import { MAX_MARKDOWN_LENGTH } from "@broccoli/web-sdk/pages";
import { useState } from "react";

import { EmployeeSearch, type PersonOption } from "@/features/employees";
import { PickerButton } from "@/features/records";
import { t } from "@/i18n";

import type { ListField } from "./listField";
import { numberCommit } from "./recordFormFieldValues";

/** What a form field holds: an id or text, a number, a boolean, or nothing. */
export type FormValue = string | number | boolean | null;

type Props = {
  /** Names the control for its label, one per form and field. */
  id: string;
  field: ListField;
  value: FormValue;
  /** A person's name by id, or how their name reads while unknown. */
  shown: (id: string) => string;
  /** A viewer without the record's update right keeps its value and cannot change it. */
  disabled: boolean;
  onChange: (value: FormValue) => void;
  /** A person this form picked, so the field shows their name before the page reads it again. */
  onPersonPicked: (person: PersonOption) => void;
};

/** One form field by its kind, showing the record's value and giving each deliberate change. */
export function RecordFormField({
  id,
  field,
  value,
  shown,
  disabled,
  onChange,
  onPersonPicked,
}: Props) {
  switch (field.kind) {
    case "PERSON":
      return (
        <PersonInput
          id={id}
          field={field}
          value={typeof value === "string" ? value : null}
          shown={shown}
          disabled={disabled}
          onPick={(person) => {
            if (person) onPersonPicked(person);
            onChange(person?.id ?? null);
          }}
        />
      );
    case "MARKDOWN":
      return (
        <MarkdownInput
          id={id}
          field={field}
          value={value}
          disabled={disabled}
          onChange={onChange}
        />
      );
    case "BOOLEAN":
      return (
        <BooleanInput
          id={id}
          field={field}
          checked={value === true}
          disabled={disabled}
          onChange={onChange}
        />
      );
    case "CHOICE":
      return (
        <ChoiceInput id={id} field={field} value={value} disabled={disabled} onChange={onChange} />
      );
    case "NUMBER":
      return (
        <NumberInput id={id} field={field} value={value} disabled={disabled} onChange={onChange} />
      );
    default:
      return null;
  }
}

/** A person field: the record's person, picked from the people search. */
function PersonInput({
  id,
  field,
  value,
  shown,
  disabled,
  onPick,
}: {
  id: string;
  field: ListField;
  value: string | null;
  shown: (id: string) => string;
  disabled: boolean;
  onPick: (person: PersonOption | null) => void;
}) {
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

/** A Markdown field's text, which a viewer without access reads without editing. */
function MarkdownInput({
  id,
  field,
  value,
  disabled,
  onChange,
}: {
  id: string;
  field: ListField;
  value: FormValue;
  disabled: boolean;
  onChange: (value: FormValue) => void;
}) {
  const editor = (
    <MarkdownField
      id={id}
      label={field.label}
      defaultValue={typeof value === "string" ? value : ""}
      maxLength={MAX_MARKDOWN_LENGTH}
      onChange={onChange}
    />
  );
  // The editor is a contenteditable surface, which only a disabled fieldset makes uneditable.
  return disabled ? <fieldset disabled>{editor}</fieldset> : editor;
}

/** A boolean field: the web SDK checkbox, its label beside it. */
function BooleanInput({
  id,
  field,
  checked,
  disabled,
  onChange,
}: {
  id: string;
  field: ListField;
  checked: boolean;
  disabled: boolean;
  onChange: (value: FormValue) => void;
}) {
  return (
    <div className="flex min-h-11 items-center gap-3">
      <Checkbox
        id={id}
        checked={checked}
        disabled={disabled}
        onCheckedChange={(next: boolean) => next !== checked && onChange(next)}
      />
      <Label htmlFor={id}>{field.label}</Label>
    </div>
  );
}

/** A choice field: the field's options in a menu, with one that empties it. */
function ChoiceInput({
  id,
  field,
  value,
  disabled,
  onChange,
}: {
  id: string;
  field: ListField;
  value: FormValue;
  disabled: boolean;
  onChange: (value: FormValue) => void;
}) {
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
            {field.options.length > 0 && <DropdownMenuSeparator />}
            <DropdownMenuRadioItem value="" closeOnClick>
              {t("processes.form.none")}
            </DropdownMenuRadioItem>
          </DropdownMenuRadioGroup>
        </DropdownMenuContent>
      </DropdownMenu>
    </div>
  );
}

/** A number field: typed text that commits on blur or Enter, and goes back to the value on Escape. */
function NumberInput({
  id,
  field,
  value,
  disabled,
  onChange,
}: {
  id: string;
  field: ListField;
  value: FormValue;
  disabled: boolean;
  onChange: (value: FormValue) => void;
}) {
  const current = numberOf(value);
  // The text typed for a number; a number a refetch brings replaces it.
  const [typed, setTyped] = useState({ value: current, text: numberTextOf(current) });
  const draft = typed.value === current ? typed.text : numberTextOf(current);
  const commit = (input: HTMLInputElement) => {
    // A partial entry such as "-" reports no value at all: it goes back to the value and saves nothing.
    if (input.validity.badInput) {
      setTyped({ value: current, text: numberTextOf(current) });
      return;
    }
    const next = numberCommit(draft, current);
    if (next === undefined) setTyped({ value: current, text: numberTextOf(current) });
    else onChange(next);
  };
  return (
    <div className="grid gap-1.5">
      <Label htmlFor={id}>{field.label}</Label>
      <Input
        id={id}
        type="number"
        inputMode="decimal"
        value={draft}
        disabled={disabled}
        onChange={(event) => setTyped({ value: current, text: event.target.value })}
        onBlur={(event) => commit(event.currentTarget)}
        onKeyDown={(event) => {
          if (event.key === "Enter") {
            event.preventDefault();
            commit(event.currentTarget);
          }
          if (event.key === "Escape") {
            // Escape goes back to the value without also closing the page.
            event.stopPropagation();
            setTyped({ value: current, text: numberTextOf(current) });
          }
        }}
      />
    </div>
  );
}

/** A field's value as a number, null when it holds none. */
function numberOf(value: FormValue): number | null {
  if (typeof value === "number") return Number.isFinite(value) ? value : null;
  if (typeof value === "string" && value.trim() !== "") {
    const number = Number(value);
    return Number.isFinite(number) ? number : null;
  }
  return null;
}

/** A number as its input text, or empty for none. */
function numberTextOf(value: number | null): string {
  return value === null ? "" : String(value);
}
