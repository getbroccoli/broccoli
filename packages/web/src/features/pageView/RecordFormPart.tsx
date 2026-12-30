import { type ComponentRenderProps, useBoundProp, useStateStore } from "@json-render/react";
import { isFieldShown } from "@getbroccoli/sdk/customFields";
import { type RecordFormProps } from "@getbroccoli/web-sdk/pages";
import { cn, DiscardPrompt } from "@getbroccoli/web-sdk/ui";
import { use, useEffect, useId, useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";

import type { PersonOption } from "@/features/employees";

import { formPersonName, hasValue, isPicked, type ListField } from "./listField";
import { changedFieldsOf } from "./changedFieldsOf";
import { DraftUploads } from "./draftUploads";
import { fieldErrorText } from "./fieldErrorText";
import { FieldSaveNote } from "./FieldSaveNote";
import { InDialog } from "./inDialog";
import { PageCall, type PageFieldError, useFormInstance } from "./pageCall";
import { PageSide, SIDE_ROW_CLASSES } from "./pageSide";
import { PageTitle } from "./pageTitle";
import { idOf } from "./idOf";
import { moneyValueOf } from "./moneyValue";
import { RecordFormField, type FormValue } from "./RecordFormField";
import { RecordUnavailable } from "./RecordUnavailable";
import { SaveButtons } from "./SaveButtons";
import { SaveOnLeave } from "./SaveOnLeave";
import { TitleInput } from "./TitleInput";
import { typedText } from "./typedText";
import { useButtonSave } from "./useButtonSave";
import { useFieldErrors } from "./useFieldErrors";
import { useMoneyCommits } from "./useMoneyCommits";
import { savesByField, useFieldEmitter, useFieldSave, useQueuedFieldWrites } from "./useFieldSave";
import { type PageRecord, usePageRecord } from "./usePageRecord";

/** Each field's value, as the form writes it into its state. */
type FormValues = Record<string, FormValue>;

type Props = Omit<RecordFormProps, "state"> & { state?: FormValues };

/**
 * Inputs for a record's fields, showing its values: the first change writes every field to
 * `<state>`, the record's values with the change, and saves nothing, as a step's action does. Until
 * then `<state>` stays empty, so a page shows Save only after a deliberate change. With its
 * `change` event bound, it saves each change as you go: each committed change, or Markdown when
 * focus leaves it, writes the field and gives `change`, whose call the field follows on its own;
 * a `saveField` binding saves any number of fields, a `call` binding holds one.
 * With save "on_button" on a page, Save writes every field and gives `save`; inside a Dialog, its
 * Buttons save instead. Where the page names this form's field as its title, a form outside a
 * Dialog edits it in the page's heading instead of the body; in the side slot the fields read as
 * label and value rows.
 */
export function RecordFormPart({ element, bindings, on }: ComponentRenderProps<Props>) {
  const { recordType, recordId, fields, state, save: saveMode, hints } = element.props;
  const [form, setForm] = useBoundProp<FormValues | undefined>(state, bindings?.state);
  const pageTitle = use(PageTitle);
  const inSide = use(PageSide);
  const change = on("change");
  const save = on("save");
  const asYouGo = change.bound && saveMode !== "on_button";
  const inDialog = use(InDialog);
  const withButtons = saveMode === "on_button" && !inDialog;
  const formInstance = useFormInstance();
  const { fieldErrorsOf } = use(PageCall);
  const { submit, fieldSave, buttonSave } = useFormSaves(formInstance, setForm, save);
  const { errorOf, markChanged } = useFieldErrors(
    withButtons ? buttonSave.fieldErrors : fieldErrorsOf(formInstance),
  );
  const id = idOf(recordId);
  const emitField = useFieldEmitter(element.on, recordType, id, () => submit(change.emit));
  // Blank only for a form the page declares without a record, never one whose binding is unset.
  const blankWithoutId = !Object.hasOwn(element.props, "recordId");
  const record = usePageRecord(recordType, id, fields, { blankWithoutId });
  const moneyCommitRef = useMoneyCommits(formInstance, bindings?.state, record, asYouGo);
  // Names of the people picked here, which the record's own labels do not hold.
  const [picked, setPicked] = useState<ReadonlyMap<string, PersonOption>>(new Map());
  // Per form, so two forms on a page with a field of the same name keep their labels apart.
  const formId = useId();
  const container = useRef<HTMLDivElement>(null);
  const { draft, fieldId, uploads, uploadingFields, reportUpload } = useFormDraft(
    bindings?.state,
    formId,
    withButtons,
  );
  const { queueSave, removeSave, sendNow } = useQueuedFieldWrites(id, (field, value) => {
    const latest = draft();
    if (latest?.[field] === value) setForm(withoutField(latest, field));
  });
  const { resets, resetEditors } = useEditorResets();
  useLayoutEffect(() => () => setForm(undefined), [id, setForm]);
  useBlankDefaults(blankWithoutId && form === undefined, record, setForm);
  if (record.status !== "ready") return <RecordUnavailable record={record} />;
  const start = startValuesOf(record, blankWithoutId);
  // The draft holds only the fields the person changed, so a saved field shows the record's own value again.
  const values = form === undefined ? start : { ...start, ...form };
  const changed = changedFieldsOf(start, values).length > 0;
  const byField = asYouGo && savesByField(element.on);
  const isReadOnly = ({ name }: ListField) =>
    ((asYouGo || withButtons) && !record.canUpdate) ||
    (byField && !record.editableFields.includes(name));
  const personOf = (id: string) => picked.get(id) ?? record.labels.people.get(id);
  const describe = (field: ListField, value: FormValue) => (error: PageFieldError) =>
    fieldErrorText(error, { choice: isPicked(field), value });
  // The page draws this text field as its title, so the form leaves it out; a dialog's form keeps it.
  const titleField = inDialog
    ? undefined
    : record.fields.find((field) => field.name === pageTitle?.field && field.kind === "TEXT");
  // A saved field shows the record's text again, so a draft never writes over a newer value. Only
  // the title names the record in its address, so only its change may move the page.
  const saveAsYouGo = (field: ListField, value: FormValue) =>
    queueSave(
      field.name,
      value,
      (settle) =>
        fieldSave.start(
          field.name,
          () => emitField(field.name, value),
          field === titleField ? { from: start[field.name], to: value } : undefined,
          describe(field, value),
          settle,
        ),
      () => saveChange(field, value),
    );
  const edit = (field: ListField, value: FormValue) => {
    markChanged(field.name);
    setForm({ ...(asYouGo ? draft() : (draft() ?? values)), [field.name]: value });
    if (asYouGo) saveChange(field, value);
  };
  const saveChange = (field: ListField, value: FormValue) =>
    field.kind === "MARKDOWN" ? saveMarkdown(field) : saveAsYouGo(field, value);
  const saveMarkdown = (field: ListField, focus = document.activeElement) => {
    const row = document.getElementById(`${fieldId(field)}-row`);
    if (!row || row.contains(focus) || uploads.getSnapshot().has(fieldId(field))) return;
    typed.saveTyped(field);
  };
  const putBack = (field: ListField) => {
    setForm(withoutField(draft(), field.name));
    fieldSave.undo(field.name);
  };
  const typed = typedText({ fields: record.fields, start, draft, save: saveAsYouGo, putBack });
  const undo = (field: ListField) => {
    removeSave(field.name);
    putBack(field);
    resetEditors([field.name]);
  };
  const cancel = () => {
    buttonSave.cancel();
    resetEditors(record.names);
  };
  const errorTextOf = (field: ListField) => {
    const save = fieldSave.saveOf(field.name);
    if (asYouGo && save.status === "refused") return save.reason;
    const error = errorOf(field.name);
    return error && describe(field, values[field.name] ?? null)(error);
  };
  return (
    <div ref={container} className={cn("grid gap-4", inSide && SIDE_ROW_CLASSES)}>
      {asYouGo && <SaveOnLeave form={container} typed={typed} sendNow={sendNow} />}
      {titleField &&
        pageTitle?.host &&
        createPortal(
          <TitleInput
            value={textOf(values[titleField.name])}
            maxLength={titleField.maxLength ?? undefined}
            error={errorTextOf(titleField)}
            editable={record.canUpdate && !isReadOnly(titleField)}
            disabled={buttonSave.saving}
            save={
              asYouGo
                ? { state: fieldSave.saveOf(titleField.name), onUndo: () => undo(titleField) }
                : undefined
            }
            onChange={(value) => edit(titleField, value)}
          />,
          pageTitle.host,
        )}
      {formFieldsOf(record, values)
        .filter((field) => field !== titleField)
        // An empty field its viewer may not change is left out, as in a detail.
        .filter((field) => !isReadOnly(field) || hasValue(record.values[field.name]))
        .map((field) => (
          <div
            key={`${id}-${field.name}`}
            id={asYouGo && field.kind === "MARKDOWN" ? `${fieldId(field)}-row` : undefined}
            className="min-w-0"
            onBlur={asYouGo ? (event) => saveMarkdown(field, event.relatedTarget) : undefined}
          >
            <RecordFormField
              // Undo and Cancel start a new editor, as Markdown keeps its own text.
              key={resets[field.name] ?? 0}
              id={fieldId(field)}
              field={field}
              attachmentRecord={attachmentRecordOf(element.props, id, record.canUpdate)}
              value={values[field.name] ?? null}
              savedValue={blankWithoutId ? null : start[field.name]}
              error={errorTextOf(field)}
              hint={hints?.[field.name]}
              createsMissing={element.props.createsMissing?.includes(field.name)}
              shown={(id) => formPersonName(personOf(id), record.labels.peopleLoading)}
              personOf={personOf}
              disabled={isReadOnly(field) || buttonSave.saving}
              onChange={(value) => edit(field, value)}
              commitMoney={moneyCommitRef(field)}
              onImagePendingChange={(pending) =>
                reportUpload(field, pending, asYouGo ? () => saveMarkdown(field) : undefined)
              }
              onPersonPicked={(person) =>
                setPicked((names) => new Map(names).set(person.id, person))
              }
            />
            {asYouGo && (
              <FieldSaveNote save={fieldSave.saveOf(field.name)} onUndo={() => undo(field)} />
            )}
          </div>
        ))}
      {withButtons && record.canUpdate && (
        <>
          <SaveButtons
            reason={buttonSave.reason}
            canSave={changed && uploadingFields === 0}
            saving={buttonSave.saving}
            onSave={() => submit(() => buttonSave.save({ ...start, ...(draft() ?? values) }))}
            onCancel={cancel}
          />
          {/* Saving moves freely, as a save's `then` may open another page. */}
          <DiscardPrompt unsaved={changed && !buttonSave.saving} />
        </>
      )}
    </div>
  );
}

/** A blank form's state holds the defaults it shows, so a create action gets them without an edit. */
function useBlankDefaults(
  empty: boolean,
  record: PageRecord,
  setForm: (values: FormValues) => void,
) {
  const seed = empty && record.status === "ready" && Object.keys(record.values).length > 0;
  useEffect(() => {
    if (seed && record.status === "ready") setForm(startValuesOf(record, true));
  }, [seed, record, setForm]);
}

/** Counts Undo and Cancel per field, so those editors start again with the record's values. */
function useEditorResets() {
  const [resets, setResets] = useState<Record<string, number>>({});
  const resetEditors = (names: readonly string[]) =>
    setResets((counts) => ({
      ...counts,
      ...Object.fromEntries(names.map((name) => [name, (counts[name] ?? 0) + 1])),
    }));
  return { resets, resetEditors };
}

/** The form's saves, each action started as this form's submission so its refusal shows only here. */
function useFormSaves(
  form: object,
  setForm: (values: Readonly<Record<string, FormValue>> | undefined) => void,
  save: { emit: () => void },
) {
  const forms = use(PageCall).forms;
  const submit = (emit: () => void) => forms.submit(form, emit);
  return {
    submit,
    fieldSave: useFieldSave(),
    buttonSave: useButtonSave({ setForm, saveEvent: save }),
  };
}

function useFormDraft(path: string | undefined, formId: string, withButtons: boolean) {
  const { get } = useStateStore();
  const uploads = use(DraftUploads);
  const [uploadingFields, setUploadingFields] = useState(0);
  const draft = () => (path === undefined ? undefined : (get(path) as FormValues | undefined));
  const fieldId = (field: ListField) => `${formId}-${field.name}`;
  const reportUpload = (field: ListField, pending: boolean, afterUpload?: () => void) => {
    const id = fieldId(field);
    uploads.setPending(
      id,
      pending && path !== undefined ? `${path === "/" ? "" : path}/${field.name}` : undefined,
    );
    if (withButtons) setUploadingFields((count) => count + (pending ? 1 : -1));
    if (pending || !afterUpload) return;
    const editor = document.getElementById(id);
    // Closing also clears the pending count. Wait until React has removed the editor.
    queueMicrotask(() => {
      if (editor?.isConnected) afterUpload();
    });
  };
  return { draft, fieldId, uploads, uploadingFields, reportUpload };
}

/** Each field's value as the record holds it, in the shape the form writes. */
function startValuesOf(
  record: Pick<PageRecord & { status: "ready" }, "names" | "fields" | "values">,
  blank: boolean,
): FormValues {
  return Object.fromEntries(
    record.names.flatMap((name) => {
      const field = record.fields.find((each) => each.name === name);
      if (field?.formula) return [];
      const value = startOf(field, record.values[name]);
      return blank && field?.kind === "MONEY" && value === null ? [] : [[name, value]];
    }),
  );
}

/** A field's starting value in the form, in the shape its kind stores. */
function startOf(field: ListField | undefined, value: unknown): FormValue {
  if (field?.kind === "MARKDOWN") return textOf(value);
  if (field?.kind === "BOOLEAN") return value === true;
  if (field?.kind === "NUMBER") return typeof value === "number" ? value : null;
  if (field?.kind === "MONEY") return moneyValueOf(value);
  if (field?.kind === "PEOPLE") return memberIdsOf(value);
  return idOf(value);
}

/** The draft without one field, so that field follows the record's value again. */
function withoutField(form: FormValues | undefined, name: string): FormValues | undefined {
  const rest = { ...form };
  delete rest[name];
  return Object.keys(rest).length > 0 ? rest : undefined;
}

/** A people field's stored ids, or none when the record holds anything else. */
function memberIdsOf(value: unknown): readonly string[] {
  return Array.isArray(value) ? value.filter((id): id is string => typeof id === "string") : [];
}

/** A Markdown field's text, or empty when the record holds none. */
function textOf(value: unknown): string {
  return typeof value === "string" ? value : "";
}

/** The record a Markdown field's images join, once it exists; the form's `images` may turn them off. */
function attachmentRecordOf(
  { recordType, images = true }: Props,
  recordId: string | null | undefined,
  canUpdate: boolean,
) {
  return recordId ? { recordType, recordId, canUpload: images && canUpdate } : undefined;
}

/** The fields a form can show by the values as edited; never a formula field. */
function formFieldsOf(
  record: Extract<PageRecord, { status: "ready" }>,
  edited: FormValues,
): readonly ListField[] {
  const values = { ...record.values, ...edited };
  return record.fields.filter((field) => !field.formula && isFieldShown(field, values));
}
