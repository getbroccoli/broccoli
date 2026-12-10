import { type ComponentRenderProps, useBoundProp } from "@json-render/react";
import { useId, useLayoutEffect, useState } from "react";

import { type PersonOption, personName } from "@/features/employees";
import { t } from "@/i18n";

import type { ListField } from "./listField";
import { fieldErrorText } from "./fieldErrorText";
import { idOf } from "./idOf";
import { RecordFormField, type FormValue } from "./RecordFormField";
import { RecordUnavailable } from "./RecordUnavailable";
import { useFieldErrors } from "./useFieldErrors";
import { usePageRecord } from "./usePageRecord";

/** Each field's value, as the form writes it into its state. */
type FormValues = Record<string, FormValue>;

type Props = { recordType: string; recordId?: unknown; fields: string[]; state?: FormValues };

/**
 * Inputs for a record's fields, showing its values: the first change writes every field to
 * `<state>`, the record's values with the change, and saves nothing, as a step's action does. Until
 * then `<state>` stays empty, so a page shows Save only after a deliberate change. With its
 * `change` event bound, each committed change writes its field and gives `change`, so such a form
 * holds one field and saves at once.
 */
export function RecordFormPart({ element, bindings, on }: ComponentRenderProps<Props>) {
  const { recordType, recordId, fields, state } = element.props;
  const [form, setForm] = useBoundProp<FormValues | undefined>(state, bindings?.state);
  const change = on("change");
  const { errorOf, markChanged } = useFieldErrors();
  const id = idOf(recordId);
  // Blank only for a form the page declares without a record, never one whose binding is unset.
  const blankWithoutId = !Object.hasOwn(element.props, "recordId");
  const record = usePageRecord(recordType, id, fields, { blankWithoutId });
  // Names of the people picked here, which the record's own labels do not hold.
  const [picked, setPicked] = useState<ReadonlyMap<string, PersonOption>>(new Map());
  // Per form, so two forms on a page with a field of the same name keep their labels apart.
  const formId = useId();
  useLayoutEffect(() => {
    // Picks belong to the record they were made for: another record starts with none, before it paints.
    return () => setForm(undefined);
  }, [id, setForm]);
  if (record.status !== "ready") return <RecordUnavailable record={record} />;
  const values: FormValues =
    form ??
    Object.fromEntries(
      fields.map((name) => [
        name,
        startOf(
          record.fields.find((each) => each.name === name),
          record.values[name],
        ),
      ]),
    );
  const personOf = (id: string) => picked.get(id) ?? record.labels.people.get(id);
  const nameOf = (id: string) => {
    const person = personOf(id);
    if (person) return personName(person);
    return t(
      record.labels.peopleLoading ? "processes.form.nameLoading" : "processes.form.nameUnknown",
    );
  };
  const edit = (name: string, value: FormValue) => {
    markChanged(name);
    setForm({ ...values, [name]: value });
    change.emit();
  };
  return (
    <div className="grid gap-4">
      {record.fields.map((field) => {
        const error = errorOf(field.name);
        return (
          <RecordFormField
            // The record's id, so another record starts a new editor with its own text.
            key={`${id}-${field.name}`}
            id={`${formId}-${field.name}`}
            field={field}
            value={values[field.name] ?? null}
            error={
              error &&
              fieldErrorText(error.code, {
                choice: field.kind === "CHOICE",
                value: values[field.name] ?? null,
              })
            }
            shown={nameOf}
            personOf={personOf}
            disabled={change.bound && !record.canUpdate}
            onChange={(value) => edit(field.name, value)}
            onPersonPicked={(person) => setPicked((names) => new Map(names).set(person.id, person))}
          />
        );
      })}
    </div>
  );
}

/** A field's starting value in the form, in the shape its kind stores. */
function startOf(field: ListField | undefined, value: unknown): FormValue {
  if (field?.kind === "MARKDOWN") return textOf(value);
  if (field?.kind === "BOOLEAN") return value === true;
  if (field?.kind === "NUMBER") return typeof value === "number" ? value : null;
  if (field?.kind === "PEOPLE") return memberIdsOf(value);
  return idOf(value);
}

/** A people field's stored ids, or none when the record holds anything else. */
function memberIdsOf(value: unknown): readonly string[] {
  return Array.isArray(value) ? value.filter((id): id is string => typeof id === "string") : [];
}

/** A Markdown field's text, or empty when the record holds none. */
function textOf(value: unknown): string {
  return typeof value === "string" ? value : "";
}
