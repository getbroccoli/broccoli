import { useId, useState } from "react";

import type { PersonOption } from "@/features/employees";

import { LabelHidden } from "./labelHidden";
import { FieldSaveNote } from "./FieldSaveNote";
import { fieldErrorText } from "./fieldErrorText";
import { formPersonName, type ListField } from "./listField";
import type { PageFieldError } from "./pageCall";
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
  const shown = edited && edited.base === value ? edited.value : (value as FormValue);
  const save = fieldSave.saveOf(field.name);
  const personOf = (personId: string) => picked.get(personId) ?? labels.people.get(personId);
  const describe = (error: PageFieldError) =>
    fieldErrorText(error, { choice: field.kind === "CHOICE", value: shown ?? null });
  const change = (next: FormValue) => {
    const draft = { base: value, value: next };
    setEdited(draft);
    // A saved change is read back with the page, so its draft must not show again later.
    const settled = (saved: boolean) =>
      saved && setEdited((current) => (current === draft ? undefined : current));
    fieldSave.start(field.name, () => emitField(field.name, next), undefined, describe, settled);
  };
  const undo = () => {
    setEdited(undefined);
    setResets((count) => count + 1);
    fieldSave.undo(field.name);
  };
  return (
    // A change inside the cell, its menus included, is not a pick of the row. Its controls read
    // as the cell's value until hovered.
    <div
      className="min-w-32 [&_button]:border-transparent [&_button]:bg-transparent [&_button]:shadow-none [&_button:hover]:border-border"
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
