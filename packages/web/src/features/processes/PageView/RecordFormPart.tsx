import { type ComponentRenderProps, useBoundProp } from "@json-render/react";
import { type FocusEvent, useId, useLayoutEffect, useState } from "react";

import { type PersonOption, personName } from "@/features/employees";
import { t } from "@/i18n";

import type { ListField } from "./listField";
import type { PageFieldError } from "./pageCall";
import { fieldErrorText } from "./fieldErrorText";
import { FieldSaveNote } from "./FieldSaveNote";
import { idOf } from "./idOf";
import { RecordFormField, type FormValue } from "./RecordFormField";
import { RecordUnavailable } from "./RecordUnavailable";
import { useFieldErrors } from "./useFieldErrors";
import { useFieldSave } from "./useFieldSave";
import { usePageRecord } from "./usePageRecord";

/** Each field's value, as the form writes it into its state. */
type FormValues = Record<string, FormValue>;

type Props = {
  recordType: string;
  recordId?: unknown;
  fields: string[];
  state?: FormValues;
  save?: "as_you_go" | "on_button";
};

/**
 * Inputs for a record's fields, showing its values: the first change writes every field to
 * `<state>`, the record's values with the change, and saves nothing, as a step's action does. Until
 * then `<state>` stays empty, so a page shows Save only after a deliberate change. With its
 * `change` event bound, it holds one field and saves as you go: each committed change, or Markdown
 * when focus leaves it, writes the field and gives `change`, whose call the field follows on its own.
 */
export function RecordFormPart({ element, bindings, on }: ComponentRenderProps<Props>) {
  const { recordType, recordId, fields, state, save: saveMode } = element.props;
  const [form, setForm] = useBoundProp<FormValues | undefined>(state, bindings?.state);
  const change = on("change");
  const asYouGo = change.bound && saveMode !== "on_button";
  const { errorOf, markChanged } = useFieldErrors();
  // Such a form holds one field, which the page checks.
  const fieldSave = useFieldSave(fields[0] ?? "");
  const id = idOf(recordId);
  // Blank only for a form the page declares without a record, never one whose binding is unset.
  const blankWithoutId = !Object.hasOwn(element.props, "recordId");
  const record = usePageRecord(recordType, id, fields, { blankWithoutId });
  // Names of the people picked here, which the record's own labels do not hold.
  const [picked, setPicked] = useState<ReadonlyMap<string, PersonOption>>(new Map());
  // Per form, so two forms on a page with a field of the same name keep their labels apart.
  const formId = useId();
  // Counts Undos, so the editor starts again with the record's value.
  const [undos, setUndos] = useState(0);
  useLayoutEffect(() => {
    // Picks belong to the record they were made for: another record starts with none, before it paints.
    return () => setForm(undefined);
  }, [id, setForm]);
  if (record.status !== "ready") return <RecordUnavailable record={record} />;
  const start = startValuesOf(record, fields);
  const values = form ?? start;
  const personOf = (id: string) => picked.get(id) ?? record.labels.people.get(id);
  const nameOf = (id: string) => {
    const person = personOf(id);
    if (person) return personName(person);
    return t(
      record.labels.peopleLoading ? "processes.form.nameLoading" : "processes.form.nameUnknown",
    );
  };
  const describe = (field: ListField) => (error: PageFieldError) =>
    fieldErrorText(error, { choice: field.kind === "CHOICE", value: values[field.name] ?? null });
  const saveAsYouGo = (field: ListField) => fieldSave.start(() => change.emit(), describe(field));
  const edit = (field: ListField, value: FormValue) => {
    markChanged(field.name);
    setForm({ ...values, [field.name]: value });
    // Markdown saves once focus leaves it, not on each key.
    if (asYouGo && field.kind !== "MARKDOWN") saveAsYouGo(field);
  };
  const undo = (field: ListField) => {
    setForm({ ...values, [field.name]: start[field.name] ?? null });
    setUndos((count) => count + 1);
    fieldSave.undo();
  };
  /** Saves Markdown as you go once focus leaves its field with text the record does not hold. */
  const leave = (field: ListField) => (event: FocusEvent<HTMLElement>) => {
    if (field.kind !== "MARKDOWN" || event.currentTarget.contains(event.relatedTarget)) return;
    // A save on its way, or the record's own text, needs no save.
    if (fieldSave.save.status === "saving" || values[field.name] === start[field.name]) return;
    saveAsYouGo(field);
  };
  const errorTextOf = (field: ListField) => {
    if (asYouGo && fieldSave.save.status === "refused") return fieldSave.save.reason;
    const error = errorOf(field.name);
    return error && describe(field)(error);
  };
  return (
    <div className="grid gap-4">
      {record.fields.map((field) => (
        <div
          key={`${id}-${field.name}`}
          className="min-w-0"
          onBlur={asYouGo ? leave(field) : undefined}
        >
          <RecordFormField
            // Undo starts a new editor, as Markdown keeps its own text.
            key={undos}
            id={`${formId}-${field.name}`}
            field={field}
            value={values[field.name] ?? null}
            error={errorTextOf(field)}
            shown={nameOf}
            personOf={personOf}
            disabled={change.bound && (!record.canUpdate || fieldSave.save.status === "saving")}
            onChange={(value) => edit(field, value)}
            onPersonPicked={(person) => setPicked((names) => new Map(names).set(person.id, person))}
          />
          {asYouGo && <FieldSaveNote save={fieldSave.save} onUndo={() => undo(field)} />}
        </div>
      ))}
    </div>
  );
}

/** Each field's value as the record holds it, in the shape the form writes. */
function startValuesOf(
  record: { fields: readonly ListField[]; values: Record<string, unknown> },
  fields: readonly string[],
): FormValues {
  return Object.fromEntries(
    fields.map((name) => [
      name,
      startOf(
        record.fields.find((each) => each.name === name),
        record.values[name],
      ),
    ]),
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
