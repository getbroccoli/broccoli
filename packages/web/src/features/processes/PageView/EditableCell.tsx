import { useId, useState } from "react";

import type { PersonOption } from "@/features/employees";

import { LabelHidden } from "./labelHidden";
import { FieldSaveNote } from "./FieldSaveNote";
import { fieldErrorText } from "./fieldErrorText";
import { formPersonName, type ListField } from "./listField";
import type { PageFieldError } from "./pageCall";
import { RecordLabelPicker } from "./RecordLabelPicker";
import { type FormValue, RecordFormField } from "./RecordFormField";
import { useFieldEmitter, useFieldSave } from "./useFieldSave";
import type { LinkedLabels } from "./useLinkedLabels";

type Props = {
  field: ListField;
  recordType: string;
  recordId: string;
  value: unknown;
  labels: LinkedLabels;
  on: Parameters<typeof useFieldEmitter>[0];
  emit: () => void;
};

/**
 * A list cell the viewer changes in place with its field's form control, each change saving the
 * field through the list's `saveField`; a refusal shows its reason and Undo, which puts the value back.
 */
export function EditableCell({ field, recordType, recordId, value, labels, on, emit }: Props) {
  const id = useId();
  const fieldSave = useFieldSave();
  const emitField = useFieldEmitter(on, recordType, recordId, emit);
  // The changed value, shown until the list reads the record again.
  const [edited, setEdited] = useState<{ base: unknown; value: FormValue }>();
  const [resets, setResets] = useState(0);
  const [picked, setPicked] = useState<ReadonlyMap<string, PersonOption>>(new Map());
  // Once the list reads the record again, its value replaces the draft for good, even one equal to
  // the draft's base; a failed read keeps the draft, so the next change starts from it.
  if (edited && edited.base !== value) setEdited(undefined);
  const shown = edited && edited.base === value ? edited.value : (value as FormValue);
  const save = fieldSave.saveOf(field.name);
  const personOf = (personId: string) => picked.get(personId) ?? labels.people.get(personId);
  const describe = (error: PageFieldError) =>
    fieldErrorText(error, { choice: field.kind === "CHOICE", value: shown ?? null });
  const change = (next: FormValue) => {
    setEdited({ base: value, value: next });
    fieldSave.start(
      field.name,
      () => emitField(field.name, next),
      undefined,
      describe,
      () => {},
    );
  };
  const undo = () => {
    setEdited(undefined);
    setResets((count) => count + 1);
    fieldSave.undo(field.name);
  };
  // Labels save through their own picker, which reads the record's labels and sets them together.
  if (field.kind === "LABELS") {
    const labelIds = Array.isArray(value) ? value.map(String) : [];
    return (
      <div className="min-w-32" onClick={(event) => event.stopPropagation()}>
        <RecordLabelPicker record={{ recordType, recordId }} labelIds={labelIds} canChange />
      </div>
    );
  }
  return (
    // A change inside the cell, its menus included, is not a pick of the row. Its controls read
    // as the cell's value until hovered, without a picker's caret, which sits below the text.
    <div
      className="-ml-2.5 min-w-32 [&_button]:border-transparent [&_button]:bg-transparent [&_button]:shadow-none [&_button:hover]:border-border [&_[data-caret]]:hidden"
      onClick={(event) => event.stopPropagation()}
      onKeyDown={(event) => event.stopPropagation()}
    >
      <LabelHidden value>
        <RecordFormField
          key={resets}
          id={id}
          field={field}
          value={shown ?? null}
          error={save.status === "refused" ? save.reason : undefined}
          shown={(personId) => formPersonName(personOf(personId), labels.peopleLoading)}
          personOf={personOf}
          disabled={save.status === "saving"}
          onChange={change}
          onPersonPicked={(person) => setPicked((names) => new Map(names).set(person.id, person))}
        />
      </LabelHidden>
      <FieldSaveNote save={save} onUndo={undo} />
    </div>
  );
}
