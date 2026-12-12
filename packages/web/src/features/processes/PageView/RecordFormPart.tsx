import { type ComponentRenderProps, useBoundProp, useStateStore } from "@json-render/react";
import { cn } from "@getbroccoli/web-sdk/ui";
import { use, useEffect, useId, useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";

import { type PersonOption, personName } from "@/features/employees";
import { t } from "@/i18n";

import type { ListField } from "./listField";
import { changedFieldsOf } from "./changedFieldsOf";
import { DiscardPrompt } from "./DiscardPrompt";
import { DraftUploads } from "./draftUploads";
import { fieldErrorText } from "./fieldErrorText";
import { FieldSaveNote } from "./FieldSaveNote";
import { InDialog } from "./inDialog";
import { PageCall, type PageFieldError } from "./pageCall";
import { PageSide, SIDE_ROW_CLASSES } from "./pageSide";
import { PageTitle } from "./pageTitle";
import { idOf } from "./idOf";
import { RecordFormField, type FormValue } from "./RecordFormField";
import { RecordUnavailable } from "./RecordUnavailable";
import { SaveButtons } from "./SaveButtons";
import { TitleInput } from "./TitleInput";
import { useButtonSave } from "./useButtonSave";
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
  hints?: Record<string, string>;
};

/**
 * Inputs for a record's fields, showing its values: the first change writes every field to
 * `<state>`, the record's values with the change, and saves nothing, as a step's action does. Until
 * then `<state>` stays empty, so a page shows Save only after a deliberate change. With its
 * `change` event bound, it holds one field and saves as you go: each committed change, or Markdown
 * when focus leaves it, writes the field and gives `change`, whose call the field follows on its own.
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
  const asYouGo = change.bound && saveMode !== "on_button";
  const inDialog = use(InDialog);
  const withButtons = saveMode === "on_button" && !inDialog;
  // Such a form holds one field, which the page checks.
  const fieldSave = useFieldSave(fields[0] ?? "");
  const buttonSave = useButtonSave({ fields, setForm, saveEvent: on("save") });
  const pageErrors = use(PageCall).fieldErrors;
  const { errorOf, markChanged } = useFieldErrors(
    withButtons ? buttonSave.fieldErrors : pageErrors,
  );
  const id = idOf(recordId);
  // Blank only for a form the page declares without a record, never one whose binding is unset.
  const blankWithoutId = !Object.hasOwn(element.props, "recordId");
  const record = usePageRecord(recordType, id, fields, { blankWithoutId });
  // Names of the people picked here, which the record's own labels do not hold.
  const [picked, setPicked] = useState<ReadonlyMap<string, PersonOption>>(new Map());
  // Per form, so two forms on a page with a field of the same name keep their labels apart.
  const formId = useId();
  const { draft, fieldId, uploads, uploadingFields, reportUpload } = useFormDraft(
    bindings?.state,
    formId,
    withButtons,
  );
  const saving = useRef<{ value: FormValue | undefined }>(undefined);
  const nextSave = useRef<() => void>(undefined);
  // Counts Undo and Cancel, so editors start again with the record's values.
  const [resets, setResets] = useState(0);
  useLayoutEffect(() => {
    // Picks belong to the record they were made for: another record starts with none, before it paints.
    return () => {
      nextSave.current = undefined;
      setForm(undefined);
    };
  }, [id, setForm]);
  // A blank form's state holds the defaults it shows, so a create action gets them without an edit.
  const defaults = blankWithoutId && record.status === "ready" ? record.values : {};
  const seed = form === undefined && Object.keys(defaults).length > 0;
  useEffect(() => {
    if (seed && record.status === "ready") setForm(startValuesOf(record, fields));
  }, [seed, record, fields, setForm]);
  if (record.status !== "ready") return <RecordUnavailable record={record} />;
  const start = startValuesOf(record, fields);
  const values = form ?? start;
  const changed = changedFieldsOf(start, values).length > 0;
  const locked = asYouGo ? fieldSave.save.status === "saving" : buttonSave.saving;
  const personOf = (id: string) => picked.get(id) ?? record.labels.people.get(id);
  const describe = (field: ListField) => (error: PageFieldError) =>
    fieldErrorText(error, { choice: field.kind === "CHOICE", value: values[field.name] ?? null });
  // The page draws this text field as its title, so the form leaves it out; a dialog's form keeps it.
  const titleField = inDialog
    ? undefined
    : record.fields.find((field) => field.name === pageTitle?.field && field.kind === "TEXT");
  // A saved field shows the record's text again, so a draft never writes over a newer value. Only
  // the title names the record in its address, so only its change may move the page.
  const saveAsYouGo = (field: ListField, value: FormValue | undefined) => {
    if (saving.current) {
      nextSave.current =
        saving.current.value === value
          ? undefined
          : () => {
              if (field.kind === "MARKDOWN") saveMarkdown(field);
              else saveAsYouGo(field, value);
            };
      return;
    }
    saving.current = { value };
    fieldSave.start(
      () => change.emit(),
      field === titleField ? { from: start[field.name], to: value } : undefined,
      describe(field),
      (saved) => {
        saving.current = undefined;
        const next = nextSave.current;
        nextSave.current = undefined;
        if (next) next();
        else if (saved && draft()?.[field.name] === value) setForm(undefined);
      },
    );
  };
  const edit = (field: ListField, value: FormValue) => {
    markChanged(field.name);
    setForm({ ...(draft() ?? values), [field.name]: value });
    if (!asYouGo) return;
    if (field.kind === "MARKDOWN") saveMarkdown(field);
    else saveAsYouGo(field, value);
  };
  const saveMarkdown = (field: ListField, focus = document.activeElement) => {
    const row = document.getElementById(`${fieldId(field)}-row`);
    if (!row || row.contains(focus) || uploads.getSnapshot().has(fieldId(field))) return;
    const value = draft()?.[field.name];
    if (value !== undefined && value !== start[field.name]) saveAsYouGo(field, value);
  };
  const undo = (field: ListField) => {
    setForm({ ...values, [field.name]: start[field.name] ?? null });
    setResets((count) => count + 1);
    fieldSave.undo();
  };
  const cancel = () => {
    buttonSave.cancel();
    setResets((count) => count + 1);
  };
  const errorTextOf = (field: ListField) => {
    if (asYouGo && fieldSave.save.status === "refused") return fieldSave.save.reason;
    const error = errorOf(field.name);
    return error && describe(field)(error);
  };
  return (
    <div className={cn("grid gap-4", inSide && SIDE_ROW_CLASSES)}>
      {titleField &&
        pageTitle?.host &&
        createPortal(
          <TitleInput
            value={textOf(values[titleField.name])}
            error={errorTextOf(titleField)}
            editable={record.canUpdate}
            disabled={locked}
            save={asYouGo ? { state: fieldSave.save, onUndo: () => undo(titleField) } : undefined}
            onChange={(value) => edit(titleField, value)}
          />,
          pageTitle.host,
        )}
      {record.fields
        .filter((field) => field !== titleField)
        .map((field) => (
          <div
            key={`${id}-${field.name}`}
            id={asYouGo && field.kind === "MARKDOWN" ? `${fieldId(field)}-row` : undefined}
            className="min-w-0"
            onBlur={asYouGo ? (event) => saveMarkdown(field, event.relatedTarget) : undefined}
          >
            <RecordFormField
              // Undo and Cancel start a new editor, as Markdown keeps its own text.
              key={resets}
              id={fieldId(field)}
              field={field}
              attachmentRecord={id && record.canUpdate ? { recordType, recordId: id } : undefined}
              value={values[field.name] ?? null}
              error={errorTextOf(field)}
              hint={hints?.[field.name]}
              shown={(id) => formPersonName(personOf(id), record.labels.peopleLoading)}
              personOf={personOf}
              disabled={(asYouGo || withButtons) && (!record.canUpdate || locked)}
              onChange={(value) => edit(field, value)}
              onImagePendingChange={(pending) =>
                reportUpload(field, pending, asYouGo ? () => saveMarkdown(field) : undefined)
              }
              onPersonPicked={(person) =>
                setPicked((names) => new Map(names).set(person.id, person))
              }
            />
            {asYouGo && <FieldSaveNote save={fieldSave.save} onUndo={() => undo(field)} />}
          </div>
        ))}
      {withButtons && record.canUpdate && (
        <>
          <SaveButtons
            reason={buttonSave.reason}
            canSave={changed && uploadingFields === 0}
            saving={buttonSave.saving}
            onSave={() => buttonSave.save(values)}
            onCancel={cancel}
          />
          {/* Saving moves freely, as a save's `then` may open another page. */}
          <DiscardPrompt unsaved={changed && !buttonSave.saving} />
        </>
      )}
    </div>
  );
}

function formPersonName(person: Parameters<typeof personName>[0] | undefined, loading: boolean) {
  if (person) return personName(person);
  return t(loading ? "processes.form.nameLoading" : "processes.form.nameUnknown");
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
