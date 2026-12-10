import type { PersonOption } from "@/features/employees";

import type { ListField } from "../listField";
import { BooleanInput } from "./BooleanInput";
import { ChoiceInput } from "./ChoiceInput";
import { MarkdownInput } from "./MarkdownInput";
import { NumberInput } from "./NumberInput";
import { type PersonShown, PeopleInput } from "./PeopleInput";
import { PersonInput } from "./PersonInput";
import { RecordPicker } from "./RecordPicker";

/** What a form field holds: an id or text, a number, a boolean, several ids, or nothing. */
export type FormValue = string | number | boolean | readonly string[] | null;

type Props = {
  /** Names the control for its label, one per form and field. */
  id: string;
  field: ListField;
  value: FormValue;
  /** The page action's refusal of this field's value, which it shows under the field. */
  error?: string;
  /** A person's name by id, or how their name reads while unknown. */
  shown: (id: string) => string;
  /** A person's photo and names by id, when the page knows them. */
  personOf: (id: string) => PersonShown | undefined;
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
  error,
  shown,
  personOf,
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
          error={error}
          shown={shown}
          disabled={disabled}
          onPick={(person) => {
            if (person) onPersonPicked(person);
            onChange(person?.id ?? null);
          }}
        />
      );
    case "PEOPLE":
      return (
        <PeopleInput
          id={id}
          field={field}
          value={Array.isArray(value) ? value : []}
          error={error}
          shown={shown}
          personOf={personOf}
          disabled={disabled}
          onChange={onChange}
          onPersonPicked={onPersonPicked}
        />
      );
    case "LINK":
      return (
        field.to && (
          <RecordPicker
            id={id}
            label={field.label}
            recordType={field.to}
            value={typeof value === "string" ? value : null}
            error={error}
            disabled={disabled}
            onChange={onChange}
          />
        )
      );
    case "MARKDOWN":
      return (
        <MarkdownInput
          id={id}
          field={field}
          value={value}
          error={error}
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
          error={error}
          disabled={disabled}
          onChange={onChange}
        />
      );
    case "CHOICE":
      return (
        <ChoiceInput
          id={id}
          field={field}
          value={value}
          error={error}
          disabled={disabled}
          onChange={onChange}
        />
      );
    case "NUMBER":
      return (
        <NumberInput
          id={id}
          field={field}
          value={value}
          error={error}
          disabled={disabled}
          onChange={onChange}
        />
      );
    default:
      return null;
  }
}
