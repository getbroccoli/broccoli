import type { ReactNode } from "react";
import { use } from "react";

import type { PersonOption } from "@/features/employees";

import type { ListField } from "../listField";
import { PageSide } from "../pageSide";
import { BooleanInput } from "./BooleanInput";
import { ChoiceInput } from "./ChoiceInput";
import { DateInput } from "./DateInput";
import { MarkdownInput } from "./MarkdownInput";
import { MoneyInput } from "./MoneyInput";
import { NumberInput } from "./NumberInput";
import { type PersonShown, PeopleInput } from "./PeopleInput";
import { PersonInput } from "./PersonInput";
import { RecordPicker } from "./RecordPicker";
import { TextInput } from "./TextInput";
import type { MoneyValue } from "../moneyValue";

/** What a form field holds: an id or text, a number, a boolean, several ids, money, or nothing. */
export type FormValue = string | number | boolean | readonly string[] | MoneyValue | null;

type Props = {
  /** Names the control for its label, one per form and field. */
  id: string;
  field: ListField;
  attachmentRecord?: { recordType: string; recordId: string; canUpload: boolean };
  value: FormValue;
  savedValue?: FormValue;
  /** The page action's refusal of this field's value, which it shows under the field. */
  error?: string;
  /** A line under the field's label saying what to put in it. */
  hint?: string;
  /** Whether a link field's picker can add a missing record by its name. */
  createsMissing?: boolean;
  /** A person's name by id, or how their name reads while unknown. */
  shown: (id: string) => string;
  /** A person's photo and names by id, when the page knows them. */
  personOf: (id: string) => PersonShown | undefined;
  /** A viewer without the record's update right keeps its value and cannot change it. */
  disabled: boolean;
  onChange: (value: FormValue) => void;
  commitMoney?: (commit: (() => boolean) | null) => void;
  onImagePendingChange?: (pending: boolean) => void;
  /** A person this form picked, so the field shows their name before the page reads it again. */
  onPersonPicked: (person: PersonOption) => void;
};

/** One form field by its kind, showing the record's value and giving each deliberate change. */
export function RecordFormField(props: Props) {
  const inSide = use(PageSide);
  const control = CONTROL_OF[props.field.kind](props);
  // Long text, people and the side rows fill their column; every other field stays short from `sm` up.
  const full = inSide || props.field.kind === "MARKDOWN" || props.field.kind === "PEOPLE";
  return full ? control : <div className="sm:max-w-sm">{control}</div>;
}

/** The control each kind of field takes, with the form's value in that kind's shape. */
const CONTROL_OF: Record<ListField["kind"], (props: Props) => ReactNode> = {
  LABELS: () => null,
  DATETIME: () => null,
  PERSON: ({ id, field, value, error, hint, shown, disabled, onChange, onPersonPicked }) => (
    <PersonInput
      id={id}
      field={field}
      value={typeof value === "string" ? value : null}
      error={error}
      hint={hint}
      shown={shown}
      disabled={disabled}
      onPick={(person) => {
        if (person) onPersonPicked(person);
        onChange(person?.id ?? null);
      }}
    />
  ),
  PEOPLE: ({
    id,
    field,
    value,
    error,
    hint,
    shown,
    personOf,
    disabled,
    onChange,
    onPersonPicked,
  }) => (
    <PeopleInput
      id={id}
      field={field}
      value={Array.isArray(value) ? value : []}
      error={error}
      hint={hint}
      shown={shown}
      personOf={personOf}
      disabled={disabled}
      onChange={onChange}
      onPersonPicked={onPersonPicked}
    />
  ),
  LINK: ({ id, field, value, savedValue, error, hint, createsMissing, disabled, onChange }) =>
    Boolean(field.to) && (
      <RecordPicker
        id={id}
        label={field.label}
        recordType={field.to ?? ""}
        value={typeof value === "string" ? value : null}
        savedValue={typeof savedValue === "string" ? savedValue : null}
        error={error}
        hint={hint}
        createsMissing={createsMissing}
        disabled={disabled}
        onChange={onChange}
      />
    ),
  MARKDOWN: ({
    id,
    field,
    value,
    error,
    hint,
    disabled,
    onChange,
    onImagePendingChange,
    attachmentRecord,
  }) => (
    <MarkdownInput
      id={id}
      field={field}
      attachmentRecord={attachmentRecord}
      value={value}
      error={error}
      hint={hint}
      disabled={disabled}
      onChange={onChange}
      onImagePendingChange={onImagePendingChange}
    />
  ),
  BOOLEAN: ({ id, field, value, error, hint, disabled, onChange }) => (
    <BooleanInput
      id={id}
      field={field}
      checked={value === true}
      error={error}
      hint={hint}
      disabled={disabled}
      onChange={onChange}
    />
  ),
  CHOICE: ({ id, field, value, error, hint, disabled, onChange }) => (
    <ChoiceInput
      id={id}
      field={field}
      value={value}
      error={error}
      hint={hint}
      disabled={disabled}
      onChange={onChange}
    />
  ),
  DATE: ({ id, field, value, error, hint, disabled, onChange }) => (
    <DateInput
      id={id}
      field={field}
      value={typeof value === "string" ? value : null}
      error={error}
      hint={hint}
      disabled={disabled}
      onChange={onChange}
    />
  ),
  NUMBER: ({ id, field, value, error, hint, disabled, onChange }) => (
    <NumberInput
      id={id}
      field={field}
      value={value}
      error={error}
      hint={hint}
      disabled={disabled}
      onChange={onChange}
    />
  ),
  MONEY: ({ id, field, value, error, hint, disabled, onChange, commitMoney }) => (
    <MoneyInput
      id={id}
      field={field}
      value={value}
      error={error}
      hint={hint}
      disabled={disabled}
      onChange={onChange}
      commitRef={commitMoney}
    />
  ),
  TEXT: ({ id, field, value, error, hint, disabled, onChange }) => (
    <TextInput
      id={id}
      field={field}
      value={value}
      error={error}
      hint={hint}
      disabled={disabled}
      onChange={onChange}
    />
  ),
};
